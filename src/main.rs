#![windows_subsystem = "windows"]
mod anu;
mod desktop;
mod pmd;
mod press;
mod voice;
#[cfg(test)]
mod tests;
use anyhow::Result;
use desktop::Desktop;
use std::{env, path::PathBuf, sync::Arc};
use tao::{
    event::{Event, WindowEvent},
    event_loop::{ControlFlow, EventLoopBuilder},
    platform::windows::WindowExtWindows,
    window::WindowBuilder,
};
use windows_sys::Win32::UI::WindowsAndMessaging::{MessageBoxW, MB_ICONERROR};
use wry::{NewWindowResponse, WebContext, WebViewBuilder};

fn main() {
    if let Err(err) = run() {
        let msg = format!("{err:#}\0").encode_utf16().collect::<Vec<_>>();
        let caption = "Akshara\0".encode_utf16().collect::<Vec<_>>();
        unsafe {
            MessageBoxW(
                std::ptr::null_mut(),
                msg.as_ptr(),
                caption.as_ptr(),
                MB_ICONERROR,
            );
        }
    }
}
fn run() -> Result<()> {
    let exe = env::current_exe()?;
    let mut root = exe.parent().unwrap().to_path_buf();
    if root.ends_with("target/release") || root.ends_with("target/debug") {
        root = root.parent().unwrap().parent().unwrap().to_path_buf()
    }
    let event_loop = EventLoopBuilder::<String>::with_user_event().build();
    let proxy = event_loop.create_proxy();
    let window = WindowBuilder::new()
        .with_title("Akshara • Publication Studio")
        .with_window_icon(Some(tao::window::Icon::from_rgba(
            include_bytes!("../packaging/akshara.rgba").to_vec(),
            64,
            64,
        )?))
        .with_maximized(true)
        .build(&event_loop)?;
    let state = Arc::new(Desktop {
        anu: anu::Anu::load(&root),
        root,
        startup: env::args_os().nth(1).map(PathBuf::from),
        owner: window.hwnd(),
        destinations: Default::default(),
    });
    let profile = PathBuf::from(
        env::var_os("LOCALAPPDATA").unwrap_or_else(|| env::temp_dir().into_os_string()),
    )
    .join("Akshara/WebView2");
    std::fs::create_dir_all(&profile)?;
    let mut context = WebContext::new(Some(profile));
    let initial_page = env::args_os()
        .nth(2)
        .and_then(|s| s.to_str()?.parse::<usize>().ok())
        .unwrap_or(1);
    let web = WebViewBuilder::new_with_web_context(&mut context)
        // Enable pinch delivery. The editor cancels viewport zoom and scales the sheet.
        .with_hotkeys_zoom(true)
        .with_initialization_script(format!(
            "window.aksharaDesktop=true;window.aksharaVersion='{}';window.initialPage={initial_page}", env!("CARGO_PKG_VERSION")
        ))
        .with_asynchronous_custom_protocol("akshara".into(), move |_, req, responder| {
            let state = Arc::clone(&state);
            let serve = move || {
                let reply = state.route(req).unwrap_or_else(|e| {
                    desktop::response(422, "text/plain", format!("{e:#}").into_bytes())
                });
                responder.respond(reply);
            };
            std::thread::spawn(serve);
        })
        .with_navigation_handler(|url| {
            url == "http://akshara.localhost/" || url == "akshara://localhost/"
        })
        .with_new_window_req_handler(|_, _| NewWindowResponse::Deny)
        .with_ipc_handler(move |req| {
            let _ = proxy.send_event(req.into_body());
        })
        .with_url("akshara://localhost/")
        .build(&window)?;
    event_loop.run(move |event,_,control|{
        *control=ControlFlow::Wait;
        match event{
            Event::WindowEvent{event:WindowEvent::CloseRequested,..}=>{
                if web.evaluate_script("if(typeof unsavedTabs==='undefined'||!unsavedTabs()||confirm('Close all publications without saving changes?'))window.ipc.postMessage('close')").is_err(){
                    *control=ControlFlow::Exit
                }
            }
            Event::UserEvent(msg) if msg=="close"=>*control=ControlFlow::Exit,
            Event::UserEvent(msg)=>{
                if let Ok(v)=serde_json::from_str::<serde_json::Value>(&msg){
                    window.set_title(&format!("Akshara • {} • Page {} of {} • {} Anu fonts • {} layouts",v["name"].as_str().unwrap_or("Publication"),v["page"],v["pages"],v["fonts"],v["layouts"]));
                }
            }
            _=>()
        }
    });
}
