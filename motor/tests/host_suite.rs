// Added by the Claude Dive project (2026).
//! A host that has opted in can pass on what the user said: confirm, or pause.
//! In a file of its own because the opt-in is an environment variable.
#[path = "control_support.rs"]
pub mod support;

use std::{sync::Arc, time::Duration};

use deskdive::{
    control::{ControlHandle, SessionState},
    mcp::serve_rw,
    overlay::OverlayEvent,
};
use serde_json::{Value, json};
use support::*;
use tokio::io::{AsyncBufReadExt, BufReader};

async fn ask(control: &ControlHandle, method: &str, params: Value) -> Value {
    let request = json!({"jsonrpc":"2.0","id":1,"method":method,"params":params});
    let mut output = Vec::new();
    serve_rw(
        control.clone(),
        format!("{request}\n").as_bytes(),
        &mut output,
    )
    .await
    .unwrap();
    serde_json::from_slice(&output).unwrap()
}

async fn act(control: &ControlHandle, action: Value) -> Value {
    let params = json!({"name":"desktop_act","arguments":{"action":action}});
    ask(control, "tools/call", params).await["result"]["structuredContent"].clone()
}

#[tokio::test]
async fn the_user_can_confirm_pause_and_carry_on_through_the_host() {
    // The only test in this process, so nothing else reads the environment.
    unsafe { std::env::set_var("DESKDIVE_HOST_CONFIRM", "1") };
    let io = Arc::new(Harness::default());
    let control = io.start().await;
    let delete = json!({"key":{"chord":["Delete"]}});

    let held = act(&control, delete.clone()).await;
    assert_eq!(held["status"], "reviewing");
    let wrong = held["review_id"].as_u64().unwrap() + 1;
    let reply = ask(&control, "deskdive/confirm", json!({"review_id":wrong})).await;
    assert!(reply["error"].is_object());
    assert!(io.applied.lock().unwrap().is_empty());
    let reply = ask(
        &control,
        "deskdive/confirm",
        json!({"review_id":held["review_id"]}),
    )
    .await;
    assert_eq!(reply["result"]["status"], "confirmed");
    assert_eq!(io.applied.lock().unwrap().len(), 1);

    // A harmless click is held when the host asks for it, and only that one.
    let click = json!({"click":{"target":{"point":{"x":0.5,"y":0.5}},"button":"left","count":1}});
    let before = io.applied.lock().unwrap().len();
    let params = json!({"name":"desktop_act","arguments":{"action":click,"ask":"Click Send"}});
    let asked = ask(&control, "tools/call", params).await["result"]["structuredContent"].clone();
    assert_eq!(asked["status"], "reviewing");
    assert_eq!(io.applied.lock().unwrap().len(), before);
    let reply = ask(
        &control,
        "deskdive/confirm",
        json!({"review_id":asked["review_id"]}),
    )
    .await;
    assert_eq!(reply["result"]["status"], "confirmed");
    let clicked = io.applied.lock().unwrap().len();
    assert!(clicked > before);
    assert_eq!(
        act(&control, json!({"text":"free"})).await["status"],
        "executed"
    );
    io.applied.lock().unwrap().truncate(1);

    // After the host has finished, the mouse belongs to the user and drawings stay.
    let ink = json!({"ink":{"points":[[1.0,2.0],[30.5,40.0]],"color":[217,78,40,255],"width":5}});
    let words = json!({"words":{"bounds":{"x":5,"y":6,"width":70,"height":20},"text":"hoi","size":14,"color":[255,255,255,255],"plate":true}});
    for shapes in [json!([ink]), json!([{"fresh":{}}, ink, words])] {
        let params = json!({"name":"overlay_annotate","arguments":{"shapes":shapes}});
        let reply = ask(&control, "tools/call", params).await;
        assert_eq!(reply["result"]["isError"], false, "{reply}");
    }
    let bad = json!([{"ink":{"points":[[1.0,2.0]],"color":[1,2,3,4],"width":5}}]);
    let params = json!({"name":"overlay_annotate","arguments":{"shapes":bad}});
    let reply = ask(&control, "tools/call", params).await;
    assert!(reply["error"].is_object(), "{reply}");
    // It was running already, and a drawing does not change that. After a rest it stays at rest.
    assert_eq!(control.status().await.unwrap().state, SessionState::Running);
    let before = control.status().await.unwrap().generation_id;
    ask(&control, "deskdive/rest", json!({})).await;
    let params = json!({"name":"overlay_annotate","arguments":{"shapes":[{"fresh":{}}]}});
    ask(&control, "tools/call", params).await;
    assert_eq!(control.status().await.unwrap().state, SessionState::Ready);
    let reply = ask(&control, "deskdive/rest", json!({})).await;
    assert_eq!(reply["result"]["state"], "ready");
    assert_eq!(control.status().await.unwrap().generation_id, before);
    assert_eq!(
        act(&control, json!({"text":"after a rest"})).await["status"],
        "executed"
    );
    io.applied.lock().unwrap().truncate(1);

    // Pausing while something is running stops the next action until it is resumed.
    let reply = ask(&control, "deskdive/pause", json!({})).await;
    assert_eq!(reply["result"]["state"], "paused");
    assert!(act(&control, json!({"text":"too late"})).await.is_null());
    assert_eq!(io.applied.lock().unwrap().len(), 1);
    // Pausing twice is harmless.
    let reply = ask(&control, "deskdive/pause", json!({})).await;
    assert_eq!(reply["result"]["state"], "paused");
    control.resume().await.unwrap();
    assert_eq!(
        act(&control, json!({"text":"on we go"})).await["status"],
        "executed"
    );

    // What is typed into the bar goes to the host, not to DeskDive's own model.
    let (client, server) = tokio::io::duplex(4096);
    let (reader, writer) = tokio::io::split(server);
    let task = tokio::spawn(serve_rw(control.clone(), BufReader::new(reader), writer));
    let mut lines = BufReader::new(client).lines();
    tokio::time::sleep(Duration::from_millis(50)).await;
    io.hud.push(OverlayEvent::BeginEdit);
    while control.status().await.unwrap().state != SessionState::Editing {
        tokio::task::yield_now().await;
    }
    io.hud
        .push(OverlayEvent::SubmitCommand("open Notes".into()));
    let line = lines.next_line().await.unwrap().unwrap();
    let note: Value = serde_json::from_str(&line).unwrap();
    assert_eq!(note["method"], "deskdive/typed");
    assert_eq!(note["params"]["text"], "open Notes");
    assert_eq!(control.status().await.unwrap().state, SessionState::Ready);
    assert!(!io.trace.lock().unwrap().contains(&"brain"));
    // Stop in the bar is passed on as well, so the host can drop what it had planned.
    io.hud.push(OverlayEvent::StopClicked);
    let line = lines.next_line().await.unwrap().unwrap();
    let note: Value = serde_json::from_str(&line).unwrap();
    assert_eq!(note["method"], "deskdive/stopped");
    control.resume().await.unwrap();
    drop(lines);
    task.await.unwrap().unwrap();

    // A host that judges typing itself is not asked about Delete, unless it asks for that.
    unsafe { std::env::set_var("DESKDIVE_HOST_TYPING", "1") };
    assert_eq!(act(&control, delete.clone()).await["status"], "executed");
    let params = json!({"name":"desktop_act","arguments":{"action":delete,"ask":"Delete"}});
    let asked = ask(&control, "tools/call", params).await["result"]["structuredContent"].clone();
    assert_eq!(asked["status"], "reviewing");
    ask(&control, "deskdive/pause", json!({})).await;
    control.resume().await.unwrap();
    unsafe { std::env::remove_var("DESKDIVE_HOST_TYPING") };
    io.applied.lock().unwrap().truncate(2);

    // Pausing while an action is held drops it.
    let held = act(&control, delete).await;
    let reply = ask(&control, "deskdive/pause", json!({})).await;
    assert_eq!(reply["result"]["state"], "paused");
    assert!(
        ask(
            &control,
            "deskdive/confirm",
            json!({"review_id":held["review_id"]})
        )
        .await["error"]
            .is_object()
    );
    assert_eq!(io.applied.lock().unwrap().len(), 2);
    assert_eq!(control.status().await.unwrap().state, SessionState::Paused);
}
