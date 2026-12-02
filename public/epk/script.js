
document.querySelectorAll('.copy').forEach(function (b) {
  b.addEventListener('click', function () {
    var el = document.getElementById(b.dataset.copy), txt = el.textContent.trim();
    function done(ok) { b.textContent = ok ? 'Copié' : 'Sélectionné'; setTimeout(function () { b.textContent = 'Copier'; }, 1800); }
    function select() { var r = document.createRange(); r.selectNodeContents(el); var s = getSelection(); s.removeAllRanges(); s.addRange(r); done(false); }
    try { navigator.clipboard.writeText(txt).then(function () { done(true); }, select); } catch (e) { select(); }
  });
});

// Met en pause la vidéo du concert quand elle sort de l'écran
(function () {
  var v = document.querySelector('.concert video');
  if (!v || !('IntersectionObserver' in window)) return;
  new IntersectionObserver(function (entries) {
    entries.forEach(function (e) { if (!e.isIntersecting && !v.paused) v.pause(); });
  }, { threshold: 0.15 }).observe(v);
})();
