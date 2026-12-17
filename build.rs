use std::{env, path::PathBuf, process::Command};
fn main() {
    println!("cargo:rerun-if-changed=packaging/akshara.ico");
    println!("cargo:rerun-if-changed=packaging/akshara.rc");
    let obj = PathBuf::from(env::var_os("OUT_DIR").unwrap()).join("icon.o");
    assert!(Command::new("windres")
        .args(["-i", "packaging/akshara.rc", "-O", "coff", "-o"])
        .arg(&obj)
        .status()
        .unwrap()
        .success());
    println!("cargo:rustc-link-arg={}", obj.display());
}
