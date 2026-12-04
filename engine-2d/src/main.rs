mod scenes_atmos;
mod scenes_sketch;
mod schema;

use std::fs;
use std::path::PathBuf;
use std::process::ExitCode;

use clap::Parser;
use fframes::{
    AudioMap, Duration, FFramesContext, Frame, RenderOptions, Svgr, Video,
    cpu::CpuRenderingBackend, render,
};

use schema::{Storyboard, Timing, resolve_active_shot};

#[derive(Parser, Debug)]
#[command(name = "engine-2d", about = "Data-driven 2D fframes renderer for Cartoon2d3dLightEngine")]
struct Cli {
    /// Path to storyboard.json
    #[arg(long)]
    storyboard: PathBuf,

    /// Path to timing.json
    #[arg(long)]
    timing: PathBuf,

    /// Output path (.mp4 or .svg)
    #[arg(long)]
    out: PathBuf,

    /// Optional single frame index to render (useful with .svg output)
    #[arg(long)]
    frame: Option<usize>,
}

struct LightEngine2DVideo {
    storyboard: Storyboard,
    timing: Timing,
}

impl Video for LightEngine2DVideo {
    const FPS: usize = 30;
    const WIDTH: usize = 1080;
    const HEIGHT: usize = 1920;

    fn duration(&self) -> Duration<'_> {
        Duration::Seconds(self.timing.duration.max(0.5) as f32)
    }

    fn audio(&self) -> AudioMap<'_> {
        AudioMap::none()
    }

    fn render_frame<'a>(&'a self, frame: Frame, _ctx: &FFramesContext<'a, '_>) -> Svgr<'a> {
        let t = frame.seconds() as f64;
        let active = resolve_active_shot(&self.storyboard, &self.timing, t);
        match self.storyboard.style.as_str() {
            "2d-atmos" => scenes_atmos::render_atmos_frame(&self.storyboard, active.as_ref(), frame),
            _ => scenes_sketch::render_sketch_frame(&self.storyboard, active.as_ref(), frame),
        }
    }
}

fn main() -> ExitCode {
    let cli = Cli::parse();

    let sb_raw = match fs::read_to_string(&cli.storyboard) {
        Ok(s) => s,
        Err(err) => {
            eprintln!("Failed to read storyboard {:?}: {err}", cli.storyboard);
            return ExitCode::FAILURE;
        }
    };
    let storyboard: Storyboard = match serde_json::from_str(&sb_raw) {
        Ok(sb) => sb,
        Err(err) => {
            eprintln!("Invalid storyboard JSON: {err}");
            return ExitCode::FAILURE;
        }
    };

    let tm_raw = match fs::read_to_string(&cli.timing) {
        Ok(s) => s,
        Err(err) => {
            eprintln!("Failed to read timing {:?}: {err}", cli.timing);
            return ExitCode::FAILURE;
        }
    };
    let timing: Timing = match serde_json::from_str(&tm_raw) {
        Ok(tm) => tm,
        Err(err) => {
            eprintln!("Invalid timing JSON: {err}");
            return ExitCode::FAILURE;
        }
    };

    let fps = storyboard.meta.fps.max(1);
    let video = LightEngine2DVideo { storyboard, timing };

    if cli.out.extension().and_then(|e| e.to_str()) == Some("svg") {
        let idx = cli.frame.unwrap_or(0);
        let t = idx as f64 / fps as f64;
        let active = resolve_active_shot(&video.storyboard, &video.timing, t);
        let frame = Frame::new(idx, idx, fps);
        let svg = match video.storyboard.style.as_str() {
            "2d-atmos" => scenes_atmos::render_atmos_frame(&video.storyboard, active.as_ref(), frame),
            _ => scenes_sketch::render_sketch_frame(&video.storyboard, active.as_ref(), frame),
        };
        if let Err(err) = fs::write(&cli.out, svg.value) {
            eprintln!("Failed to write SVG {:?}: {err}", cli.out);
            return ExitCode::FAILURE;
        }
        return ExitCode::SUCCESS;
    }

    let options = RenderOptions {
        override_fps: Some(fps),
        load_system_fonts: true,
        ..Default::default()
    };

    if let Err(err) = render(&cli.out, &video, CpuRenderingBackend::default(), &options) {
        eprintln!("fframes render failed: {err}");
        return ExitCode::FAILURE;
    }

    ExitCode::SUCCESS
}
