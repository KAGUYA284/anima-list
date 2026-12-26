// Transient overlays live outside #app so background refreshes do not dismiss them.
export function showDialog(title, content, onClose) {
    const overlay = document.createElement('div');
    overlay.className = 'data-dialog-overlay';
    overlay.innerHTML = `<section class="data-dialog" role="dialog" aria-modal="true" aria-labelledby="dialogTitle">
        <div class="dialog-top"><h2 id="dialogTitle"></h2><button class="btn btn-secondary" data-dismiss>返回</button></div>
        ${content}</section>`;
    overlay.querySelector('h2').textContent = title;
    const previous = document.activeElement;
    const close = () => {
        document.removeEventListener('keydown', key);
        overlay.remove();
        onClose?.();
        previous?.focus?.({preventScroll:true});
    };
    const key = e => {
        if (e.key === 'Escape') close();
        if (e.key !== 'Tab') return;
        const controls = [...overlay.querySelectorAll('button:enabled, input:enabled, textarea, a[href]')].filter(x => x.getClientRects().length);
        if (e.shiftKey && document.activeElement === controls[0]) { e.preventDefault(); controls.at(-1)?.focus(); }
        else if (!e.shiftKey && document.activeElement === controls.at(-1)) { e.preventDefault(); controls[0]?.focus(); }
    };
    overlay.addEventListener('click', e => { if (e.target === overlay || e.target.closest('[data-dismiss]')) close(); });
    document.addEventListener('keydown', key);
    document.body.appendChild(overlay);
    overlay.querySelector('[data-dismiss]').focus();
    return { overlay, close };
}
