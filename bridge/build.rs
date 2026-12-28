//! The controller page is built from Groove's own parts (`npm run build:pad` in the folder above) and goes inside the program.

use std::{env, fs, path::PathBuf};

fn main() {
    println!("cargo:rerun-if-changed=page/index.html");
    println!("cargo:rerun-if-env-changed=GROOVE_PAD_REQUIRED");
    let out = PathBuf::from(env::var_os("OUT_DIR").expect("cargo sets OUT_DIR")).join("pad.html");
    let page = match fs::read("page/index.html") {
        Ok(page) => page,
        // a build of the program alone still works, and says what is missing; the released ones must have it
        Err(_) if env::var_os("GROOVE_PAD_REQUIRED").is_none() => {
            b"<!doctype html><meta charset=utf-8><p>The controller page is not built. Run <code>npm run build:pad</code> in Groove's folder, then build Groove Link again.".to_vec()
        }
        Err(e) => panic!("the controller page is not built ({e}): run `npm run build:pad` first"),
    };
    fs::write(out, page).expect("writing the page");
}
