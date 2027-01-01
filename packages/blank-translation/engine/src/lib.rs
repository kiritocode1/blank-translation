//! The functions that `src/firefox.ts` calls. Everything goes through plain memory, so the JavaScript side
//! needs no generated code: it asks for memory with `alloc`, writes bytes into it and passes the address.

use fxtranslate::engine::Engine;
use fxtranslate::segment::{Segmenter, Span};

/// JavaScript already split the text into sentences.
struct Whole;
impl Segmenter for Whole {
    fn sentences(&self, src: &str) -> Vec<Span> {
        vec![Span { start: 0, end: src.len() }]
    }
}

pub struct Loaded {
    engine: Engine,
    /// The last translation. It stays valid until the next call.
    answer: String,
}

#[no_mangle]
pub extern "C" fn alloc(size: usize) -> *mut u8 {
    let mut bytes = Vec::<u8>::with_capacity(size);
    let address = bytes.as_mut_ptr();
    std::mem::forget(bytes);
    address
}

/// # Safety
/// `address` came from `alloc(size)` and was not freed yet.
#[no_mangle]
pub unsafe extern "C" fn dealloc(address: *mut u8, size: usize) {
    drop(Vec::from_raw_parts(address, 0, size));
}

unsafe fn bytes<'a>(address: *const u8, size: usize) -> &'a [u8] {
    std::slice::from_raw_parts(address, size)
}

/// Loads a model and returns its address, or 0 when the files are not a model. It copies what it needs.
///
/// # Safety
/// Each address and size is a block that `alloc` returned.
#[no_mangle]
pub unsafe extern "C" fn load(
    model: *const u8,
    model_size: usize,
    source_words: *const u8,
    source_words_size: usize,
    target_words: *const u8,
    target_words_size: usize,
    shortlist: *const u8,
    shortlist_size: usize,
) -> *mut Loaded {
    match Engine::from_bytes(
        bytes(model, model_size),
        bytes(source_words, source_words_size),
        bytes(target_words, target_words_size),
    ) {
        Ok(engine) => Box::into_raw(Box::new(Loaded {
            engine: engine.with_shortlist_bytes(bytes(shortlist, shortlist_size)),
            answer: String::new(),
        })),
        Err(_) => std::ptr::null_mut(),
    }
}

/// Translates one sentence and returns the size of the answer, which `answer` has the address of.
///
/// # Safety
/// `loaded` came from `load`, and `text` is a block that `alloc` returned.
#[no_mangle]
pub unsafe extern "C" fn translate(loaded: *mut Loaded, text: *const u8, size: usize) -> usize {
    let loaded = &mut *loaded;
    let text = String::from_utf8_lossy(bytes(text, size));
    loaded.answer = loaded.engine.translate_segmented(&text, &Whole);
    loaded.answer.len()
}

/// # Safety
/// `loaded` came from `load`.
#[no_mangle]
pub unsafe extern "C" fn answer(loaded: *const Loaded) -> *const u8 {
    (&*loaded).answer.as_ptr()
}
