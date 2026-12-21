import fs from "node:fs";
import path from "node:path";

export const SVG_MAX_BYTES = 64 * 1024;
export const SVG_MAX_NODES = 180;
export const SUBTITLE_LANE_TOP_Y = 1210;

const FORBIDDEN_TAGS = new Set(["script", "foreignobject"]);
const EVENT_ATTR_RE = /^on[a-z0-9_-]*$/i;
const HTTP_URL_RE = /https?:\/\//i;
const JS_URL_RE = /javascript\s*:/i;
const CSS_IMPORT_RE = /@import\b/i;
const THAI_SAFE_FONT_RE = /noto\s*sans\s*thai/i;

/**
 * Resolve a storyboard-relative SVG path safely inside `projectDir`.
 * Rejects absolute paths, `..` traversal segments, non-`.svg` extensions, and escapes outside `projectDir`.
 *
 * @param {string} svgRelPath
 * @param {string} projectDir
 * @returns {{ ok: boolean, absPath?: string, normalizedRel?: string, error?: string }}
 */
export function resolveProjectSvgPath(svgRelPath, projectDir) {
  if (typeof svgRelPath !== "string" || !svgRelPath.trim()) {
    return { ok: false, error: "SVG path must be a non-empty relative string." };
  }
  const raw = svgRelPath.trim();
  if (/^[a-zA-Z]:[\\/]/.test(raw) || raw.startsWith("/") || raw.startsWith("\\")) {
    return { ok: false, error: `SVG path "${raw}" must be relative to the project directory (absolute paths are forbidden).` };
  }
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//i.test(raw)) {
    return { ok: false, error: `SVG path "${raw}" must be a local project file (external URLs are forbidden).` };
  }
  const slashNorm = raw.replace(/\\/g, "/");
  const segments = slashNorm.split("/");
  if (segments.some((seg) => seg === "..")) {
    return { ok: false, error: `SVG path "${raw}" must not contain ".." path traversal.` };
  }
  if (!/\.svg$/i.test(slashNorm)) {
    return { ok: false, error: `SVG path "${raw}" must point to a .svg file.` };
  }
  if (!projectDir || typeof projectDir !== "string") {
    return { ok: false, error: `Cannot resolve "${raw}" without a project directory.` };
  }
  const rootAbs = path.resolve(projectDir);
  const targetAbs = path.resolve(rootAbs, slashNorm);
  const relFromRoot = path.relative(rootAbs, targetAbs);
  if (!relFromRoot || relFromRoot.startsWith("..") || path.isAbsolute(relFromRoot)) {
    return { ok: false, error: `SVG path "${raw}" escapes the project directory.` };
  }
  return { ok: true, absPath: targetAbs, normalizedRel: slashNorm };
}

/**
 * Parse an SVG `viewBox` attribute string into `{ x, y, width, height }` or `null`.
 * @param {string} viewBoxStr
 */
export function parseViewBox(viewBoxStr) {
  if (typeof viewBoxStr !== "string") return null;
  const parts = viewBoxStr.trim().split(/[\s,]+/).filter(Boolean);
  if (parts.length !== 4) return null;
  const nums = parts.map(Number);
  if (nums.some((n) => !Number.isFinite(n))) return null;
  const [x, y, width, height] = nums;
  if (width <= 0 || height <= 0) return null;
  return { x, y, width, height };
}

/**
 * Parse attributes from an opening XML tag body (after the tag name, before optional `/`).
 * Returns `{ attrs: Array<{ name: string, value: string }>, error?: string }`.
 */
function parseTagAttributes(rawBody) {
  const attrs = [];
  let i = 0;
  const len = rawBody.length;
  while (i < len) {
    while (i < len && /\s/.test(rawBody[i])) i++;
    if (i >= len) break;

    const nameStart = i;
    while (i < len && !/[\s=/>]/.test(rawBody[i])) i++;
    const name = rawBody.slice(nameStart, i);
    if (!name || !/^[A-Za-z_:][A-Za-z0-9._:-]*$/.test(name)) {
      return { attrs, error: `Invalid XML attribute name near "${rawBody.slice(nameStart, nameStart + 24)}".` };
    }

    while (i < len && /\s/.test(rawBody[i])) i++;
    if (i >= len || rawBody[i] !== "=") {
      return { attrs, error: `XML attribute "${name}" is missing "=".` };
    }
    i++; // skip '='
    while (i < len && /\s/.test(rawBody[i])) i++;
    if (i >= len || (rawBody[i] !== '"' && rawBody[i] !== "'")) {
      return { attrs, error: `XML attribute "${name}" value must be quoted.` };
    }
    const quote = rawBody[i++];
    const valStart = i;
    while (i < len && rawBody[i] !== quote) i++;
    if (i >= len) {
      return { attrs, error: `Unclosed quote in XML attribute "${name}".` };
    }
    const value = rawBody.slice(valStart, i);
    i++; // skip closing quote
    attrs.push({ name, value });
  }
  return { attrs };
}

/**
 * Validate SVG XML string against LightEngine security, complexity, and Thai font rules.
 * Zero external dependencies.
 *
 * @param {string} svgText
 * @param {string} [label]
 * @param {{ byteLength?: number }} [opts]
 * @returns {{ ok: boolean, errors: string[], warnings: string[], nodeCount: number, viewBox: { x:number, y:number, width:number, height:number } | null, hasText: boolean, hasThaiSafeFont: boolean }}
 */
export function validateSvgXml(svgText, label = "svg", opts = {}) {
  const errors = [];
  const warnings = [];

  if (typeof svgText !== "string" || !svgText.trim()) {
    return {
      ok: false,
      errors: [`${label}: SVG file is empty.`],
      warnings,
      nodeCount: 0,
      viewBox: null,
      hasText: false,
      hasThaiSafeFont: false,
    };
  }

  const byteLen = Number.isFinite(Number(opts.byteLength))
    ? Number(opts.byteLength)
    : Buffer.byteLength(svgText, "utf8");
  if (byteLen > SVG_MAX_BYTES) {
    errors.push(`${label}: SVG file size (${byteLen} bytes) exceeds 64 KB (${SVG_MAX_BYTES} bytes) budget.`);
  }

  let src = svgText;
  if (src.charCodeAt(0) === 0xfeff) src = src.slice(1);

  const stack = [];
  let rootCount = 0;
  let rootTag = null;
  let rootViewBox = null;
  let nodeCount = 0;
  let hasText = false;
  let hasThaiSafeFont = false;
  let inStyleDepth = 0;
  let styleContent = "";
  let i = 0;
  const len = src.length;
  let xmlSyntaxError = null;

  while (i < len) {
    const lt = src.indexOf("<", i);
    if (lt === -1) {
      const trailing = src.slice(i);
      if (stack.length === 0 && /\S/.test(trailing)) {
        xmlSyntaxError = `Unexpected non-whitespace text outside root <svg>: "${trailing.trim().slice(0, 32)}".`;
      } else if (inStyleDepth > 0) {
        styleContent += trailing;
      }
      break;
    }

    if (lt > i) {
      const textChunk = src.slice(i, lt);
      if (stack.length === 0 && /\S/.test(textChunk)) {
        xmlSyntaxError = `Unexpected text before/outside root <svg>: "${textChunk.trim().slice(0, 32)}".`;
        break;
      }
      if (inStyleDepth > 0) {
        styleContent += textChunk;
      }
    }

    // Comment
    if (src.startsWith("<!--", lt)) {
      const endComment = src.indexOf("-->", lt + 4);
      if (endComment === -1) {
        xmlSyntaxError = "Unclosed XML comment <!--.";
        break;
      }
      i = endComment + 3;
      continue;
    }

    // CDATA
    if (src.startsWith("<![CDATA[", lt)) {
      const endCdata = src.indexOf("]]>", lt + 9);
      if (endCdata === -1) {
        xmlSyntaxError = "Unclosed XML CDATA section.";
        break;
      }
      const cdataBody = src.slice(lt + 9, endCdata);
      if (inStyleDepth > 0) {
        styleContent += cdataBody;
      }
      i = endCdata + 3;
      continue;
    }

    // XML declaration <?xml ...?>
    if (src.startsWith("<?", lt)) {
      const endPi = src.indexOf("?>", lt + 2);
      if (endPi === -1) {
        xmlSyntaxError = "Unclosed XML processing instruction <?.";
        break;
      }
      i = endPi + 2;
      continue;
    }

    // Reject <!DOCTYPE / <!ENTITY etc.
    if (src.startsWith("<!", lt)) {
      errors.push(`${label}: <!DOCTYPE / <!ENTITY declarations are forbidden in SVG assets.`);
      const endDecl = src.indexOf(">", lt + 2);
      if (endDecl === -1) {
        xmlSyntaxError = "Unclosed XML declaration <!.";
        break;
      }
      i = endDecl + 1;
      continue;
    }

    // Find tag end '>' respecting quotes
    let j = lt + 1;
    let inQuote = null;
    while (j < len) {
      const ch = src[j];
      if (inQuote) {
        if (ch === inQuote) inQuote = null;
      } else {
        if (ch === '"' || ch === "'") inQuote = ch;
        else if (ch === ">") break;
      }
      j++;
    }
    if (j >= len) {
      xmlSyntaxError = "Unclosed XML tag '<'.";
      break;
    }

    const rawTag = src.slice(lt + 1, j).trim();
    i = j + 1;

    if (!rawTag) {
      xmlSyntaxError = "Empty XML tag '<>'.";
      break;
    }

    // Closing tag </...>
    if (rawTag.startsWith("/")) {
      const closeName = rawTag.slice(1).trim();
      if (!closeName || /\s/.test(closeName)) {
        xmlSyntaxError = `Malformed closing tag "</${closeName}>".`;
        break;
      }
      if (stack.length === 0) {
        xmlSyntaxError = `Unexpected closing tag "</${closeName}>" with no matching open tag.`;
        break;
      }
      const top = stack.pop();
      if (top !== closeName) {
        xmlSyntaxError = `Mismatched closing tag "</${closeName}>" (expected "</${top}>").`;
        break;
      }
      const localClose = closeName.includes(":") ? closeName.split(":").pop() : closeName;
      if (localClose.toLowerCase() === "style" && inStyleDepth > 0) {
        inStyleDepth--;
        if (HTTP_URL_RE.test(styleContent)) {
          errors.push(`${label}: external http(s):// URL in <style> is forbidden.`);
        }
        if (JS_URL_RE.test(styleContent)) {
          errors.push(`${label}: javascript: URL in <style> is forbidden.`);
        }
        if (CSS_IMPORT_RE.test(styleContent)) {
          errors.push(`${label}: CSS @import in <style> is forbidden.`);
        }
        if (THAI_SAFE_FONT_RE.test(styleContent)) {
          hasThaiSafeFont = true;
        }
        styleContent = "";
      }
      continue;
    }

    const selfClosing = rawTag.endsWith("/");
    const tagContent = selfClosing ? rawTag.slice(0, -1).trim() : rawTag;
    const nameMatch = tagContent.match(/^([A-Za-z_:][A-Za-z0-9._:-]*)([\s\S]*)$/);
    if (!nameMatch) {
      xmlSyntaxError = `Malformed XML tag "<${tagContent.slice(0, 24)}>".`;
      break;
    }
    const tagName = nameMatch[1];
    const localTag = (tagName.includes(":") ? tagName.split(":").pop() : tagName).toLowerCase();
    const attrStr = nameMatch[2];

    const parsedAttrs = parseTagAttributes(attrStr);
    if (parsedAttrs.error) {
      xmlSyntaxError = parsedAttrs.error;
      break;
    }

    if (stack.length === 0) {
      rootCount++;
      if (rootCount === 1) {
        rootTag = localTag;
      } else {
        xmlSyntaxError = `Multiple root XML elements found (only one root <svg> is allowed).`;
        break;
      }
    } else {
      nodeCount++;
    }

    if (FORBIDDEN_TAGS.has(localTag)) {
      errors.push(`${label}: forbidden <${tagName}> element is not allowed in SVG assets.`);
    }
    if (localTag === "text" || localTag === "tspan") {
      hasText = true;
    }

    for (const { name, value } of parsedAttrs.attrs) {
      const lowerName = name.toLowerCase();
      if (EVENT_ATTR_RE.test(lowerName)) {
        errors.push(`${label}: event attribute "${name}" on <${tagName}> is forbidden.`);
      }
      const isXmlNs = lowerName === "xmlns" || lowerName.startsWith("xmlns:");
      if (!isXmlNs && HTTP_URL_RE.test(value)) {
        errors.push(`${label}: external http(s):// URL in "${name}" on <${tagName}> is forbidden.`);
      }
      if (!isXmlNs && JS_URL_RE.test(value)) {
        errors.push(`${label}: javascript: URL in "${name}" on <${tagName}> is forbidden.`);
      }
      if ((lowerName === "font-family" || lowerName === "style") && THAI_SAFE_FONT_RE.test(value)) {
        hasThaiSafeFont = true;
      }
      if (stack.length === 0 && localTag === "svg" && name === "viewBox") {
        rootViewBox = parseViewBox(value);
      }
    }

    if (!selfClosing) {
      stack.push(tagName);
      if (localTag === "style") {
        inStyleDepth++;
        styleContent = "";
      }
    }
  }

  if (xmlSyntaxError) {
    errors.push(`${label}: invalid XML (${xmlSyntaxError})`);
  } else if (stack.length > 0) {
    errors.push(`${label}: invalid XML (unclosed tag "<${stack[stack.length - 1]}>").`);
  }

  if (rootCount === 0 || rootTag !== "svg") {
    errors.push(`${label}: root element must be <svg>.`);
  } else if (!rootViewBox) {
    errors.push(`${label}: root <svg> must declare an explicit valid viewBox="minX minY width height".`);
  }

  if (nodeCount > SVG_MAX_NODES) {
    errors.push(`${label}: SVG has ${nodeCount} DOM/shape nodes, exceeding budget of ${SVG_MAX_NODES}.`);
  }

  if (hasText && !hasThaiSafeFont) {
    warnings.push(
      `${label}: [svg-thai-font] SVG contains <text> without "Noto Sans Thai" font-family; add font-family="Noto Sans Thai, Kanit, sans-serif" so Thai text renders reliably.`
    );
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    nodeCount,
    viewBox: rootViewBox,
    hasText,
    hasThaiSafeFont,
  };
}

/**
 * Validate a referenced `.svg` file on disk inside `projectDir`.
 *
 * @param {string} svgRelPath
 * @param {string} projectDir
 * @param {string} [label]
 */
export function validateSvgFile(svgRelPath, projectDir, label = "svg") {
  const pathRes = resolveProjectSvgPath(svgRelPath, projectDir);
  if (!pathRes.ok) {
    return {
      ok: false,
      errors: [`${label}: ${pathRes.error}`],
      warnings: [],
      nodeCount: 0,
      viewBox: null,
      absPath: null,
    };
  }

  if (!fs.existsSync(pathRes.absPath)) {
    return {
      ok: false,
      errors: [`${label}: SVG file not found: ${pathRes.normalizedRel}`],
      warnings: [],
      nodeCount: 0,
      viewBox: null,
      absPath: pathRes.absPath,
    };
  }

  const stat = fs.statSync(pathRes.absPath);
  if (!stat.isFile()) {
    return {
      ok: false,
      errors: [`${label}: SVG path is not a file: ${pathRes.normalizedRel}`],
      warnings: [],
      nodeCount: 0,
      viewBox: null,
      absPath: pathRes.absPath,
    };
  }

  if (stat.size > SVG_MAX_BYTES) {
    return {
      ok: false,
      errors: [`${label}: SVG file size (${stat.size} bytes) exceeds 64 KB (${SVG_MAX_BYTES} bytes) budget.`],
      warnings: [],
      nodeCount: 0,
      viewBox: null,
      absPath: pathRes.absPath,
    };
  }

  const text = fs.readFileSync(pathRes.absPath, "utf8");
  const xmlRes = validateSvgXml(text, label, { byteLength: stat.size });
  return {
    ...xmlRes,
    absPath: pathRes.absPath,
  };
}
