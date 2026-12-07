// Evita que se abra una consola extra en Windows al ejecutar la app compilada.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    dota_coach_desktop_lib::run()
}
