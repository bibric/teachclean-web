import { dotnet } from './_framework/dotnet.js'

// Папка, где C# хранит базу, настройки и фото (см. TeachClean/Helpers/AppPaths.cs)
const DATA_DIR = '/data';

const runtime = await dotnet
    .withDiagnosticTracing(false)
    .withApplicationArgumentsFromQuery()
    .create();

// Связываем /data с IndexedDB и подтягиваем сохранённые данные до запуска приложения
const FS = runtime.Module.FS;
FS.mkdir(DATA_DIR);
FS.mount(FS.filesystems.IDBFS, { autoPersist: false }, DATA_DIR);
await new Promise((ok, fail) => FS.syncfs(true, e => e ? fail(e) : ok()));

let saving = false, again = false;
function save() {
    if (saving) { again = true; return; }
    saving = true;
    FS.syncfs(false, e => {
        if (e) console.error('TeachClean: не удалось сохранить данные', e);
        saving = false;
        if (again) { again = false; save(); }
    });
}
setInterval(save, 1000);
document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
window.addEventListener('pagehide', save);

// Просим браузер не удалять данные при нехватке места
navigator.storage?.persist?.();

if ('serviceWorker' in navigator && location.protocol === 'https:')
    navigator.serviceWorker.register('./sw.js');

const config = runtime.getConfig();
setupKeyboard((await runtime.getAssemblyExports(config.mainAssemblyName)).KeyboardBridge);
await runtime.runMain(config.mainAssemblyName, [globalThis.location.href]);

/**
 * Ввод текста. Avalonia берёт буквы из keydown, но экранная клавиатура iPad часто присылает текст
 * только в beforeinput (подсказки, автозамена, кириллица) — и тогда ничего не печаталось.
 * Делаем один путь для всех: печатные символы идут из beforeinput в KeyboardBridge (C#),
 * а keydown с буквой до Avalonia не доходит, чтобы символ не задвоился.
 */
function setupKeyboard(bridge) {
    const isField = t => t instanceof HTMLInputElement && t.classList.contains('avalonia-input-element');
    const debug = new URLSearchParams(location.search).has('keys') ? debugPanel() : null;
    let lastBackspace = 0;

    document.addEventListener('focusin', e => {
        if (!isField(e.target)) return;
        e.target.setAttribute('autocorrect', 'off');
        e.target.setAttribute('autocomplete', 'off');
    }, true);

    document.addEventListener('keydown', e => {
        if (!isField(e.target)) return;
        debug?.(`keydown key=${JSON.stringify(e.key)} code=${e.code} composing=${e.isComposing}`);
        if (e.key === 'Backspace') lastBackspace = performance.now();
        if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && !e.isComposing)
            e.stopImmediatePropagation();
    }, true);

    document.addEventListener('beforeinput', e => {
        if (!isField(e.target)) return;
        debug?.(`beforeinput ${e.inputType} data=${JSON.stringify(e.data)} composing=${e.isComposing}`);
        if (e.isComposing) return; // составной ввод (японский и т. п.) Avalonia обрабатывает сама
        try {
            if (e.inputType === 'insertText' && e.data) {
                e.preventDefault();
                bridge.InsertText(e.data);
            } else if (e.inputType === 'insertReplacementText') {
                const text = e.data ?? e.dataTransfer?.getData('text/plain');
                if (text == null) return;
                e.preventDefault();
                const r = e.getTargetRanges()[0];
                if (r) bridge.Backspace(r.endOffset - r.startOffset);
                bridge.InsertText(text);
            } else if (e.inputType === 'deleteContentBackward' && performance.now() - lastBackspace > 150) {
                // стирание без keydown Backspace
                e.preventDefault();
                bridge.Backspace(1);
            }
        } catch (err) {
            debug?.('ошибка: ' + err);
        }
    }, true);
}

/** Диагностика ввода: открыть приложение с ?keys в адресе — внизу появится журнал событий клавиатуры. */
function debugPanel() {
    const box = document.createElement('pre');
    box.style.cssText = 'position:fixed;left:8px;right:8px;bottom:90px;max-height:30vh;overflow:auto;margin:0;padding:8px;' +
        'background:rgba(0,0,0,.8);color:#7f7;font:11px monospace;z-index:9999;pointer-events:none;white-space:pre-wrap';
    document.body.appendChild(box);
    return line => {
        box.textContent = (line + '\n' + box.textContent).slice(0, 4000);
    };
}
