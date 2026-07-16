use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{Emitter, Manager};
use tts::{Gender, Tts, Voice};
use whisper_rs::{FullParams, SamplingStrategy, WhisperContext, WhisperContextParameters};

mod research;

#[derive(Clone, Serialize)]
pub struct BackendStatus {
    pub database: String,
    pub whisper: String,
    pub tts: String,
}

pub(crate) struct AppState {
    status: Mutex<BackendStatus>,
    database_path: Mutex<Option<PathBuf>>,
    whisper_context: Arc<Mutex<Option<WhisperContext>>>,
    whisper_error: Mutex<Option<String>>,
}

struct TtsState {
    engine: Mutex<Option<Tts>>,
    request_id: Mutex<u64>,
}

#[derive(Clone, Debug, Serialize)]
struct TtsVoiceInfo {
    id: String,
    name: String,
    language: String,
    gender: Option<String>,
}

fn normalize_tts_language(language: &str) -> Result<&'static str, String> {
    match language.to_lowercase().replace('_', "-").split('-').next() {
        Some("en") => Ok("en-US"),
        Some("he") => Ok("he-IL"),
        Some("el") => Ok("el-GR"),
        _ => Err("Rhelo TTS supports English, Hebrew, and Greek only.".to_string()),
    }
}

fn voice_matches_language(voice: &Voice, language: &str, exact: bool) -> bool {
    let candidate = voice
        .language()
        .to_string()
        .to_lowercase()
        .replace('_', "-");
    let target = language.to_lowercase();
    if exact {
        candidate == target
    } else {
        candidate.split('-').next() == target.split('-').next()
    }
}

fn select_tts_voice(
    voices: &[Voice],
    language: &str,
    preferred_voice_id: Option<&str>,
) -> Option<Voice> {
    if let Some(preferred) = preferred_voice_id {
        if let Some(voice) = voices.iter().find(|voice| voice.id() == preferred) {
            return Some(voice.clone());
        }
    }
    const PREFERRED_FEMALE_NAMES: &[&str] = &[
        "samantha", "ava", "allison", "serena", "karen", "tessa", "martha", "melina",
    ];
    voices
        .iter()
        .find(|voice| {
            voice_matches_language(voice, language, true)
                && voice.gender() == Some(Gender::Female)
                && PREFERRED_FEMALE_NAMES
                    .iter()
                    .any(|name| voice.name().to_lowercase().contains(name))
        })
        .or_else(|| {
            voices.iter().find(|voice| {
                let name = voice.name().to_lowercase();
                voice_matches_language(voice, language, true)
                    && (name.contains("premium") || name.contains("enhanced"))
            })
        })
        .or_else(|| {
            voices.iter().find(|voice| {
                voice_matches_language(voice, language, true)
                    && voice.gender() == Some(Gender::Female)
            })
        })
        .or_else(|| {
            voices
                .iter()
                .find(|voice| voice_matches_language(voice, language, true))
        })
        .or_else(|| {
            voices.iter().find(|voice| {
                voice_matches_language(voice, language, false)
                    && voice.gender() == Some(Gender::Female)
            })
        })
        .or_else(|| {
            voices
                .iter()
                .find(|voice| voice_matches_language(voice, language, false))
        })
        .cloned()
}

#[derive(Debug, Serialize)]
struct Session {
    session_id: String,
    title: String,
    content: String,
    updated_at: String,
}

#[derive(Serialize)]
struct SessionsResponse {
    sessions: Vec<Session>,
}

#[derive(Serialize)]
struct CreateSessionResponse {
    status: &'static str,
    session_id: String,
    title: String,
    content: String,
}

#[derive(Serialize)]
struct UpdateSessionResponse {
    status: &'static str,
    session: Session,
}

#[derive(Serialize)]
struct DeleteSessionResponse {
    status: &'static str,
    session_id: String,
}

#[derive(Debug, Serialize)]
struct ChapterVerse {
    id: String,
    book: String,
    chapter: i64,
    verse: i64,
    text_en: String,
    text_original: String,
    text_hi: String,
    text_te: String,
    text_ml: String,
    text_ta: String,
    cross_references_count: i64,
    places_count: i64,
    commentaries: Vec<String>,
    morphology: serde_json::Value,
}

struct ChapterVerseRecord {
    id: String,
    book: String,
    chapter: i64,
    verse: i64,
    text_en: Option<String>,
    text_original: Option<String>,
    text_hi: Option<String>,
    text_te: Option<String>,
    text_ml: Option<String>,
    text_ta: Option<String>,
    cross_references_count: i64,
    places_count: i64,
    morphology: Option<String>,
}

#[derive(Serialize)]
struct ChapterResponse {
    verses: Vec<ChapterVerse>,
    translation_code: &'static str,
}

pub(crate) fn open_database(path: &Path) -> Result<Connection, String> {
    let connection = Connection::open(path)
        .map_err(|error| format!("Failed to open the Rhelo database: {error}"))?;
    connection
        .busy_timeout(Duration::from_secs(5))
        .map_err(|error| format!("Failed to configure SQLite busy timeout: {error}"))?;
    connection
        .execute_batch("PRAGMA foreign_keys = ON;")
        .map_err(|error| format!("Failed to configure SQLite: {error}"))?;
    Ok(connection)
}

pub(crate) fn database_path(state: &AppState) -> Result<PathBuf, String> {
    let status = state
        .status
        .lock()
        .map_err(|_| "Failed to lock backend status".to_string())?
        .database
        .clone();
    if status == "failed" {
        return Err("BACKEND_FAILED".to_string());
    }

    state
        .database_path
        .lock()
        .map_err(|_| "Failed to lock database state".to_string())?
        .clone()
        .ok_or_else(|| "BACKEND_NOT_READY".to_string())
}

fn update_backend_status(
    app: &tauri::AppHandle,
    update: impl FnOnce(&mut BackendStatus),
) -> Result<(), String> {
    let state = app.state::<AppState>();
    let snapshot = {
        let mut status = state
            .status
            .lock()
            .map_err(|_| "Failed to lock backend status".to_string())?;
        update(&mut status);
        status.clone()
    };
    app.emit("rhelo-backend-updated", snapshot)
        .map_err(|error| format!("Failed to emit backend status: {error}"))
}

#[tauri::command]
fn get_backend_status(state: tauri::State<'_, AppState>) -> Result<BackendStatus, String> {
    state
        .status
        .lock()
        .map_err(|_| "Failed to lock backend status".to_string())
        .map(|status| status.clone())
}

fn read_session(connection: &Connection, session_id: &str) -> Result<Option<Session>, String> {
    connection
        .query_row(
            "SELECT session_id, title, content, updated_at FROM sessions WHERE session_id = ?1",
            [session_id],
            |row| {
                Ok(Session {
                    session_id: row.get(0)?,
                    title: row.get(1)?,
                    content: row.get(2)?,
                    updated_at: row.get(3)?,
                })
            },
        )
        .optional()
        .map_err(|error| format!("Failed to read the study session: {error}"))
}

pub(crate) fn normalize_english_translation(translation_code: Option<&str>) -> &'static str {
    match translation_code {
        Some("en_web") => "en_web",
        Some("en_kjv") => "en_kjv",
        _ => "en_bsb",
    }
}

#[tauri::command]
fn fetch_chapter(
    book: String,
    chapter: i64,
    translation_code: Option<String>,
    state: tauri::State<'_, AppState>,
) -> Result<ChapterResponse, String> {
    let book = book.trim().to_ascii_uppercase();
    if book.is_empty() {
        return Err("A Scripture book code is required.".to_string());
    }
    if chapter < 1 {
        return Err("The chapter number must be greater than zero.".to_string());
    }

    let translation_code = normalize_english_translation(translation_code.as_deref());
    let connection = open_database(&database_path(&state)?)?;
    let mut statement = connection
        .prepare(
            "SELECT
                v.id,
                v.book,
                v.chapter,
                v.verse,
                COALESCE(et.text, v.text_en) AS active_text_en,
                v.text_original,
                v.text_hi,
                v.text_te,
                v.text_ml,
                v.text_ta,
                (SELECT COUNT(*) FROM cross_references cr WHERE cr.from_verse = v.id),
                (SELECT COUNT(*) FROM verse_geography vg WHERE vg.verse_id = v.id),
                v.morphology
             FROM verses v
             LEFT JOIN verse_translations et
               ON et.verse_id = v.id AND et.translation_code = ?1
             WHERE v.book = ?2 AND v.chapter = ?3
             ORDER BY v.verse",
        )
        .map_err(|error| format!("Failed to prepare the chapter query: {error}"))?;

    let records = statement
        .query_map(params![translation_code, book, chapter], |row| {
            Ok(ChapterVerseRecord {
                id: row.get(0)?,
                book: row.get(1)?,
                chapter: row.get(2)?,
                verse: row.get(3)?,
                text_en: row.get(4)?,
                text_original: row.get(5)?,
                text_hi: row.get(6)?,
                text_te: row.get(7)?,
                text_ml: row.get(8)?,
                text_ta: row.get(9)?,
                cross_references_count: row.get(10)?,
                places_count: row.get(11)?,
                morphology: row.get(12)?,
            })
        })
        .map_err(|error| format!("Failed to read {book} {chapter}: {error}"))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|error| format!("Failed to decode {book} {chapter}: {error}"))?;
    drop(statement);

    let mut commentary_statement = connection
        .prepare("SELECT text FROM commentaries WHERE verse_id = ?1")
        .map_err(|error| format!("Failed to prepare the commentary query: {error}"))?;
    let mut verses = Vec::with_capacity(records.len());

    for record in records {
        let commentaries = commentary_statement
            .query_map([&record.id], |row| row.get::<_, String>(0))
            .map_err(|error| format!("Failed to read commentaries for {}: {error}", record.id))?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|error| format!("Failed to decode commentaries for {}: {error}", record.id))?;
        let morphology = record
            .morphology
            .as_deref()
            .and_then(|value| serde_json::from_str(value).ok())
            .filter(serde_json::Value::is_array)
            .unwrap_or_else(|| serde_json::Value::Array(Vec::new()));

        verses.push(ChapterVerse {
            id: record.id,
            book: record.book,
            chapter: record.chapter,
            verse: record.verse,
            text_en: record.text_en.unwrap_or_default(),
            text_original: record.text_original.unwrap_or_default(),
            text_hi: record.text_hi.unwrap_or_default(),
            text_te: record.text_te.unwrap_or_default(),
            text_ml: record.text_ml.unwrap_or_default(),
            text_ta: record.text_ta.unwrap_or_default(),
            cross_references_count: record.cross_references_count,
            places_count: record.places_count,
            commentaries,
            morphology,
        });
    }

    Ok(ChapterResponse {
        verses,
        translation_code,
    })
}

#[tauri::command]
fn fetch_sessions(state: tauri::State<'_, AppState>) -> Result<SessionsResponse, String> {
    let connection = open_database(&database_path(&state)?)?;
    let mut statement = connection
        .prepare(
            "SELECT session_id, title, content, updated_at FROM sessions ORDER BY updated_at DESC",
        )
        .map_err(|error| format!("Failed to prepare the sessions query: {error}"))?;
    let sessions = statement
        .query_map([], |row| {
            Ok(Session {
                session_id: row.get(0)?,
                title: row.get(1)?,
                content: row.get(2)?,
                updated_at: row.get(3)?,
            })
        })
        .map_err(|error| format!("Failed to fetch study sessions: {error}"))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|error| format!("Failed to decode study sessions: {error}"))?;
    Ok(SessionsResponse { sessions })
}

#[tauri::command]
fn create_session(
    title: String,
    content: String,
    state: tauri::State<'_, AppState>,
) -> Result<CreateSessionResponse, String> {
    let mut connection = open_database(&database_path(&state)?)?;
    let transaction = connection
        .transaction()
        .map_err(|error| format!("Failed to start the create-session transaction: {error}"))?;
    let session_id = uuid::Uuid::new_v4().to_string();
    transaction
        .execute(
            "INSERT INTO sessions (session_id, title, content) VALUES (?1, ?2, ?3)",
            params![session_id, title, content],
        )
        .map_err(|error| format!("Failed to create the study session: {error}"))?;
    transaction
        .commit()
        .map_err(|error| format!("Failed to commit the study session: {error}"))?;
    Ok(CreateSessionResponse {
        status: "success",
        session_id,
        title,
        content,
    })
}

#[tauri::command]
fn update_session(
    session_id: String,
    title: String,
    content: String,
    state: tauri::State<'_, AppState>,
) -> Result<UpdateSessionResponse, String> {
    let mut connection = open_database(&database_path(&state)?)?;
    let transaction = connection
        .transaction()
        .map_err(|error| format!("Failed to start the update-session transaction: {error}"))?;
    let changed = transaction
        .execute(
            "UPDATE sessions SET title = ?1, content = ?2, updated_at = CURRENT_TIMESTAMP WHERE session_id = ?3",
            params![title, content, session_id],
        )
        .map_err(|error| format!("Failed to update the study session: {error}"))?;
    if changed == 0 {
        return Err("The selected study session no longer exists.".to_string());
    }
    transaction
        .commit()
        .map_err(|error| format!("Failed to commit the study session: {error}"))?;
    let session = read_session(&connection, &session_id)?
        .ok_or_else(|| "The updated study session could not be reloaded.".to_string())?;
    Ok(UpdateSessionResponse {
        status: "success",
        session,
    })
}

#[tauri::command]
fn delete_session(
    session_id: String,
    state: tauri::State<'_, AppState>,
) -> Result<DeleteSessionResponse, String> {
    let mut connection = open_database(&database_path(&state)?)?;
    let transaction = connection
        .transaction()
        .map_err(|error| format!("Failed to start the delete-session transaction: {error}"))?;
    let changed = transaction
        .execute("DELETE FROM sessions WHERE session_id = ?1", [&session_id])
        .map_err(|error| format!("Failed to delete the study session: {error}"))?;
    if changed == 0 {
        return Err("The selected study session no longer exists.".to_string());
    }
    transaction
        .commit()
        .map_err(|error| format!("Failed to commit the session deletion: {error}"))?;
    Ok(DeleteSessionResponse {
        status: "success",
        session_id,
    })
}

fn prepare_database(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    // 1. Resolve source and destination DB paths
    let db_src = app
        .path()
        .resolve("rhelo.db", tauri::path::BaseDirectory::Resource)
        .map_err(|e| format!("Failed to resolve source DB path: {}", e))?;

    let db_dest = app
        .path()
        .resolve("rhelo.db", tauri::path::BaseDirectory::AppData)
        .map_err(|e| format!("Failed to resolve destination DB path: {}", e))?;

    // 2. Copy the DB if it doesn't exist in writable AppData yet
    if !db_dest.exists() {
        if let Some(parent) = db_dest.parent() {
            std::fs::create_dir_all(parent)
                .map_err(|e| format!("Failed to create AppData directories: {}", e))?;
        }
        std::fs::copy(&db_src, &db_dest).map_err(|e| {
            format!(
                "Failed to copy DB from {:?} to {:?}: {}",
                db_src, db_dest, e
            )
        })?;
    }

    Ok(db_dest)
}

#[tauri::command]
fn speak_text(
    text: String,
    lang: String,
    voice_id: Option<String>,
    rate: Option<f32>,
    pitch: Option<f32>,
    volume: Option<f32>,
    tts_state: tauri::State<'_, TtsState>,
) -> Result<(), String> {
    let mut tts_guard = tts_state
        .engine
        .lock()
        .map_err(|_| "Failed to lock TTS state")?;
    let tts = tts_guard
        .as_mut()
        .ok_or_else(|| "TTS_UNAVAILABLE".to_string())?;
    let target_language = normalize_tts_language(&lang)?;
    let voices = tts
        .voices()
        .map_err(|error| format!("Failed to query installed voices: {error}"))?;
    let voice = select_tts_voice(&voices, target_language, voice_id.as_deref())
        .ok_or_else(|| format!("No installed voice matches {target_language}."))?;

    tts.stop()
        .map_err(|error| format!("Failed to reset speech: {error}"))?;
    tts.set_voice(&voice)
        .map_err(|error| format!("Failed to select voice '{}': {error}", voice.name()))?;
    tts.set_rate(rate.unwrap_or(0.48))
        .map_err(|error| format!("Failed to set speech rate: {error}"))?;
    tts.set_pitch(pitch.unwrap_or(1.0))
        .map_err(|error| format!("Failed to set speech pitch: {error}"))?;
    tts.set_volume(volume.unwrap_or(1.0))
        .map_err(|error| format!("Failed to set speech volume: {error}"))?;
    if let Ok(mut request_id) = tts_state.request_id.lock() {
        *request_id = request_id.wrapping_add(1);
    }
    tts.speak(text, true)
        .map_err(|e| format!("Speech synthesis failed: {}", e))?;
    Ok(())
}

#[tauri::command]
fn list_tts_voices(tts_state: tauri::State<'_, TtsState>) -> Result<Vec<TtsVoiceInfo>, String> {
    let tts_guard = tts_state
        .engine
        .lock()
        .map_err(|_| "Failed to lock TTS state")?;
    let tts = tts_guard
        .as_ref()
        .ok_or_else(|| "TTS_UNAVAILABLE".to_string())?;
    let voices = tts
        .voices()
        .map_err(|error| format!("Failed to query installed voices: {error}"))?;
    Ok(voices
        .into_iter()
        .filter(|voice| {
            ["en", "he", "el"].contains(
                &voice
                    .language()
                    .to_string()
                    .to_lowercase()
                    .split('-')
                    .next()
                    .unwrap_or(""),
            )
        })
        .map(|voice| TtsVoiceInfo {
            id: voice.id(),
            name: voice.name(),
            language: voice.language().to_string(),
            gender: voice.gender().map(|gender| match gender {
                Gender::Male => "male".to_string(),
                Gender::Female => "female".to_string(),
            }),
        })
        .collect())
}

#[tauri::command]
fn stop_speech(tts_state: tauri::State<'_, TtsState>) -> Result<(), String> {
    let mut tts_guard = tts_state
        .engine
        .lock()
        .map_err(|_| "Failed to lock TTS state")?;
    let tts = tts_guard
        .as_mut()
        .ok_or_else(|| "TTS_UNAVAILABLE".to_string())?;
    tts.stop()
        .map_err(|e| format!("Failed to stop speech: {}", e))?;
    Ok(())
}

#[tauri::command]
async fn transcribe_audio(
    audio_samples: Vec<f32>,
    state: tauri::State<'_, AppState>,
) -> Result<String, String> {
    let whisper_status = state
        .status
        .lock()
        .map_err(|_| "Failed to lock backend status".to_string())?
        .whisper
        .clone();
    if whisper_status != "ready" {
        let error = state
            .whisper_error
            .lock()
            .map_err(|_| "Failed to lock Whisper error state".to_string())?
            .clone();
        return Err(error.unwrap_or_else(|| "WHISPER_NOT_READY".to_string()));
    }

    let context = Arc::clone(&state.whisper_context);
    tauri::async_runtime::spawn_blocking(move || {
        let context_guard = context
            .lock()
            .map_err(|_| "Failed to lock Whisper context".to_string())?;
        let context = context_guard
            .as_ref()
            .ok_or_else(|| "WHISPER_NOT_READY".to_string())?;
        let mut whisper_state = context
            .create_state()
            .map_err(|error| format!("Failed to create Whisper state: {error:?}"))?;

        let mut params = FullParams::new(SamplingStrategy::Greedy { best_of: 0 });
        params.set_language(Some("auto"));
        params.set_n_threads(4);
        params.set_translate(false);
        params.set_print_special(false);
        params.set_print_progress(false);
        params.set_print_realtime(false);
        params.set_print_timestamps(false);

        whisper_state
            .full(params, &audio_samples)
            .map_err(|error| format!("Whisper execution failed: {error:?}"))?;

        let mut result = String::new();
        let segment_count = whisper_state
            .full_n_segments()
            .map_err(|error| format!("Failed to get segment count: {error:?}"))?;
        for index in 0..segment_count {
            if let Ok(text) = whisper_state.full_get_segment_text(index) {
                result.push_str(&text);
            }
        }
        Ok(result.trim().to_string())
    })
    .await
    .map_err(|error| format!("Whisper worker failed: {error}"))?
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .setup(|app| {
            if cfg!(debug_assertions) {
                if let Err(err) = app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                ) {
                    eprintln!("BOOT DIAGNOSTIC: failed to initialize logging: {err:?}");
                }
            }

            app.manage(AppState {
                status: Mutex::new(BackendStatus {
                    database: "initializing".to_string(),
                    whisper: "loading".to_string(),
                    tts: "initializing".to_string(),
                }),
                database_path: Mutex::new(None),
                whisper_context: Arc::new(Mutex::new(None)),
                whisper_error: Mutex::new(None),
            });
            app.manage(TtsState {
                engine: Mutex::new(None),
                request_id: Mutex::new(0),
            });

            if let Some(window) = app.get_webview_window("main") {
                if let Err(err) = window.show() {
                    eprintln!("BOOT DIAGNOSTIC: failed to show the main window: {err:?}");
                }
                if let Err(err) = window.set_focus() {
                    eprintln!("BOOT DIAGNOSTIC: failed to focus the main window: {err:?}");
                }
            }

            let app_handle = app.handle().clone();
            tauri::async_runtime::spawn_blocking(move || {
                match prepare_database(&app_handle) {
                    Ok(database_path) => {
                        let state = app_handle.state::<AppState>();
                        if let Ok(mut path) = state.database_path.lock() {
                            *path = Some(database_path);
                            let _ = update_backend_status(&app_handle, |status| {
                                status.database = "ready".to_string();
                            });
                        } else {
                            eprintln!("CRITICAL BOOT ERROR: failed to lock database path");
                            let _ = update_backend_status(&app_handle, |status| {
                                status.database = "failed".to_string();
                            });
                        };
                    }
                    Err(error) => {
                        eprintln!("CRITICAL BOOT ERROR: {error}");
                        let _ = update_backend_status(&app_handle, |status| {
                            status.database = "failed".to_string();
                        });
                    }
                }

                match Tts::default() {
                    Ok(engine) => {
                        let tts_state = app_handle.state::<TtsState>();
                        if let Ok(mut current) = tts_state.engine.lock() {
                            *current = Some(engine);
                            let _ = update_backend_status(&app_handle, |status| {
                                status.tts = "ready".to_string();
                            });
                        } else {
                            eprintln!("BOOT DIAGNOSTIC: failed to lock TTS state");
                            let _ = update_backend_status(&app_handle, |status| {
                                status.tts = "unavailable".to_string();
                            });
                        };
                    }
                    Err(error) => {
                        eprintln!("BOOT DIAGNOSTIC: failed to initialize TTS: {error:?}");
                        let _ = update_backend_status(&app_handle, |status| {
                            status.tts = "unavailable".to_string();
                        });
                    }
                }

                let model_result = app_handle
                    .path()
                    .resolve("ggml-base.bin", tauri::path::BaseDirectory::Resource)
                    .map_err(|error| format!("Failed to resolve Whisper model resource: {error}"))
                    .and_then(|path| {
                        if !path.exists() {
                            return Err(format!(
                                "Whisper model resource was not found at {path:?}"
                            ));
                        }
                        WhisperContext::new_with_params(
                            &path.to_string_lossy(),
                            WhisperContextParameters::default(),
                        )
                        .map_err(|error| {
                            format!("Failed to load Whisper model at {path:?}: {error:?}")
                        })
                    });

                let state = app_handle.state::<AppState>();
                match model_result {
                    Ok(context) => {
                        if let Ok(mut current) = state.whisper_context.lock() {
                            *current = Some(context);
                            let _ = update_backend_status(&app_handle, |status| {
                                status.whisper = "ready".to_string();
                            });
                        } else {
                            eprintln!("BOOT DIAGNOSTIC: failed to lock Whisper context");
                            let _ = update_backend_status(&app_handle, |status| {
                                status.whisper = "failed".to_string();
                            });
                        }
                    }
                    Err(error) => {
                        eprintln!("BOOT DIAGNOSTIC: {error}");
                        if let Ok(mut current_error) = state.whisper_error.lock() {
                            *current_error = Some(error);
                        }
                        let _ = update_backend_status(&app_handle, |status| {
                            status.whisper = "failed".to_string();
                        });
                    }
                }
            });

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_backend_status,
            fetch_chapter,
            research::search_scripture,
            research::lookup_lexicon,
            research::lookup_dictionary_study_context,
            research::fetch_research_meta,
            research::fetch_verse_details,
            research::fetch_chapter_map,
            research::fetch_geography_routes,
            research::fetch_route_points,
            research::fetch_stats,
            research::search_sessions,
            research::generate_session_pdf,
            research::save_session_pdf,
            fetch_sessions,
            create_session,
            update_session,
            delete_session,
            speak_text,
            stop_speech,
            list_tts_voices,
            transcribe_audio
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|_, _| {});
}

#[cfg(test)]
mod tts_tests {
    use super::normalize_tts_language;

    #[test]
    fn normalizes_supported_tts_locales_deterministically() {
        assert_eq!(normalize_tts_language("en").unwrap(), "en-US");
        assert_eq!(normalize_tts_language("en_GB").unwrap(), "en-US");
        assert_eq!(normalize_tts_language("he").unwrap(), "he-IL");
        assert_eq!(normalize_tts_language("el-GR").unwrap(), "el-GR");
        assert!(normalize_tts_language("fr-FR").is_err());
    }
}
