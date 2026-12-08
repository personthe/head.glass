// Page-wide behaviour (loaded by index.html on desktop AND mobile)

// no right-click menu
document.addEventListener('contextmenu', event => event.preventDefault());

// no scrolling, selecting or dragging
document.body.style.overflow = 'hidden';
document.body.style.userSelect = 'none';

document.body.addEventListener('dragstart', function (e) {
    e.preventDefault();
});
