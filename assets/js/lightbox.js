/* Click-to-enlarge photo viewer for the Outdoors page grid.
   Arrows, arrow keys or a swipe step through the photos; Escape, the close
   button or a click outside the photo closes it.
   While it is open, zoom gestures zoom the photo instead of the page:
   trackpad pinch, Ctrl/Cmd + scroll, Ctrl/Cmd + plus/minus/0, double-click,
   and two-finger pinch on phones. Drag (or scroll) to move around a zoomed photo. */
(function () {
  var grid = document.querySelector(".photo-grid");
  if (!grid || typeof HTMLDialogElement !== "function") return;

  var MAX_SCALE = 4;

  var dialog = document.createElement("dialog");
  dialog.className = "lightbox";
  dialog.setAttribute("aria-label", "Photo viewer");
  dialog.innerHTML =
    '<figure class="lightbox__figure">' +
      '<div class="lightbox__frame"><img class="lightbox__img" alt="" draggable="false"></div>' +
      '<figcaption class="lightbox__caption"><span class="lightbox__text"></span><span class="lightbox__count"></span></figcaption>' +
    "</figure>" +
    '<button class="lightbox__btn lightbox__close" type="button" aria-label="Close">&times;</button>' +
    '<button class="lightbox__btn lightbox__prev" type="button" aria-label="Previous photo">&lsaquo;</button>' +
    '<button class="lightbox__btn lightbox__next" type="button" aria-label="Next photo">&rsaquo;</button>';
  document.body.appendChild(dialog);

  var img = dialog.querySelector(".lightbox__img");
  var text = dialog.querySelector(".lightbox__text");
  var count = dialog.querySelector(".lightbox__count");
  var items = [];
  var index = 0;
  var opener = null;

  /* ---------- Zoom state ---------- */

  var scale = 1, tx = 0, ty = 0;

  function render(animate) {
    img.classList.toggle("is-animating", !!animate);
    img.classList.toggle("is-zoomed", scale > 1);
    img.style.transform = scale === 1 ? "" : "translate(" + tx + "px," + ty + "px) scale(" + scale + ")";
  }

  // Keep a zoomed photo covering its own frame, so it can't be dragged off-screen.
  function clamp() {
    var size = getComputedStyle(img);
    var w = parseFloat(size.width), h = parseFloat(size.height);
    tx = Math.min(0, Math.max(w - w * scale, tx));
    ty = Math.min(0, Math.max(h - h * scale, ty));
  }

  // Zoom to `next`, keeping the screen point (x, y) fixed under the cursor or fingers.
  function zoomAt(x, y, next, animate) {
    next = Math.min(MAX_SCALE, Math.max(1, next));
    if (next === 1) { scale = 1; tx = 0; ty = 0; render(animate); return; }
    var rect = img.getBoundingClientRect();
    var ratio = next / scale;
    tx += (x - rect.left) * (1 - ratio);
    ty += (y - rect.top) * (1 - ratio);
    scale = next;
    clamp();
    render(animate);
  }

  function zoomAtCenter(next) {
    var rect = img.getBoundingClientRect();
    zoomAt(rect.left + rect.width / 2, rect.top + rect.height / 2, next, true);
  }

  function resetZoom() { scale = 1; tx = 0; ty = 0; render(false); }

  function panBy(dx, dy) { tx += dx; ty += dy; clamp(); render(false); }

  /* ---------- Opening and stepping ---------- */

  function show(i) {
    index = (i + items.length) % items.length;
    var item = items[index];
    resetZoom();
    img.src = item.src;
    img.alt = item.alt;
    text.textContent = item.caption;
    count.textContent = index + 1 + " / " + items.length;
    // Swap in the sharper version once it has loaded, if this photo is still showing.
    if (item.large !== item.src) {
      var hi = new Image();
      var wanted = index;
      hi.onload = function () { if (dialog.open && index === wanted) img.src = item.large; };
      hi.src = item.large;
    }
    // Warm the neighbours so stepping through feels instant.
    [index - 1, index + 1].forEach(function (n) { new Image().src = items[(n + items.length) % items.length].src; });
  }

  function open(i, trigger) {
    opener = trigger;
    show(i);
    document.documentElement.classList.add("lightbox-open");
    dialog.showModal();
  }

  dialog.addEventListener("close", function () {
    if (dialog.open) return; // reopened before this close event ran
    document.documentElement.classList.remove("lightbox-open");
    resetZoom();
    img.removeAttribute("src");
    if (opener) opener.focus();
  });

  grid.querySelectorAll("figure").forEach(function (figure) {
    var photo = figure.querySelector("img");
    if (!photo) return;
    var caption = figure.querySelector("figcaption");
    var src = photo.currentSrc || photo.src;
    items.push({
      src: src,
      large: src.replace("/optimized2/", "/optimized/"),
      alt: photo.alt,
      caption: caption ? caption.textContent.trim() : ""
    });
    var button = document.createElement("button");
    button.type = "button";
    button.className = "zoomable";
    button.setAttribute("aria-label", "View larger" + (photo.alt ? ": " + photo.alt : ""));
    photo.parentNode.insertBefore(button, photo);
    button.appendChild(photo);
    var position = items.length - 1;
    button.addEventListener("click", function () { open(position, button); });
  });

  dialog.querySelector(".lightbox__close").addEventListener("click", function () { dialog.close(); });
  dialog.querySelector(".lightbox__prev").addEventListener("click", function () { show(index - 1); });
  dialog.querySelector(".lightbox__next").addEventListener("click", function () { show(index + 1); });

  // A click on the dark background closes the viewer, unless it ended a drag.
  var justDragged = false;
  dialog.addEventListener("click", function (e) {
    if (justDragged) { justDragged = false; return; }
    if (e.target === dialog || e.target.classList.contains("lightbox__figure")) dialog.close();
  });

  /* ---------- Keyboard ---------- */

  dialog.addEventListener("keydown", function (e) {
    var mod = e.ctrlKey || e.metaKey;
    if (e.key === "ArrowLeft") { e.preventDefault(); show(index - 1); return; }
    if (e.key === "ArrowRight") { e.preventDefault(); show(index + 1); return; }
    // Ctrl/Cmd + plus, minus and 0 (and the bare keys) zoom the photo instead of the page.
    if (e.key === "+" || e.key === "=") { e.preventDefault(); zoomAtCenter(scale * 1.5); }
    else if (e.key === "-" || e.key === "_") { e.preventDefault(); zoomAtCenter(scale / 1.5); }
    else if (e.key === "0" && (mod || scale > 1)) { e.preventDefault(); zoomAtCenter(1); }
  });

  /* ---------- Mouse and trackpad ---------- */

  // Trackpad pinch arrives as a wheel event with ctrlKey set (Chrome, Edge, Firefox),
  // as does Ctrl + mouse wheel. Plain scrolling pans a zoomed photo.
  dialog.addEventListener("wheel", function (e) {
    if (e.ctrlKey) {
      e.preventDefault();
      zoomAt(e.clientX, e.clientY, scale * Math.exp(-e.deltaY * 0.01), false);
    } else if (scale > 1) {
      e.preventDefault();
      panBy(-e.deltaX, -e.deltaY);
    }
  }, { passive: false });

  // Safari reports trackpad pinch as its own gesture events.
  var gestureStart = 1;
  dialog.addEventListener("gesturestart", function (e) { e.preventDefault(); gestureStart = scale; });
  dialog.addEventListener("gesturechange", function (e) { e.preventDefault(); zoomAt(e.clientX, e.clientY, gestureStart * e.scale, false); });
  dialog.addEventListener("gestureend", function (e) { e.preventDefault(); });

  img.addEventListener("dblclick", function (e) {
    zoomAt(e.clientX, e.clientY, scale > 1 ? 1 : 2.5, true);
  });

  var drag = null;
  img.addEventListener("mousedown", function (e) {
    if (scale === 1 || e.button !== 0) return;
    e.preventDefault();
    drag = { x: e.clientX, y: e.clientY, moved: false };
    img.classList.add("is-dragging");
  });
  window.addEventListener("mousemove", function (e) {
    if (!drag) return;
    var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
    drag.x = e.clientX; drag.y = e.clientY;
    panBy(dx, dy);
  });
  window.addEventListener("mouseup", function () {
    if (!drag) return;
    justDragged = drag.moved;
    drag = null;
    img.classList.remove("is-dragging");
  });

  /* ---------- Touch: pinch to zoom, drag to pan, swipe to step ---------- */

  var touch = null;
  function distance(a, b) { return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); }
  function midpoint(a, b) { return { x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 }; }

  dialog.addEventListener("touchstart", function (e) {
    if (e.touches.length === 2) {
      touch = { pinch: true, dist: distance(e.touches[0], e.touches[1]), scale: scale };
    } else if (e.touches.length === 1 && !(touch && touch.pinch)) {
      touch = { pinch: false, startX: e.touches[0].clientX, x: e.touches[0].clientX, y: e.touches[0].clientY };
    }
  }, { passive: true });

  dialog.addEventListener("touchmove", function (e) {
    if (!touch) return;
    if (touch.pinch && e.touches.length === 2) {
      e.preventDefault();
      var mid = midpoint(e.touches[0], e.touches[1]);
      zoomAt(mid.x, mid.y, touch.scale * distance(e.touches[0], e.touches[1]) / touch.dist, false);
    } else if (!touch.pinch && e.touches.length === 1 && scale > 1) {
      e.preventDefault();
      var t = e.touches[0];
      panBy(t.clientX - touch.x, t.clientY - touch.y);
      touch.x = t.clientX; touch.y = t.clientY;
    }
  }, { passive: false });

  dialog.addEventListener("touchend", function (e) {
    if (!touch) return;
    if (!touch.pinch && scale === 1 && e.touches.length === 0) {
      var dx = e.changedTouches[0].clientX - touch.startX;
      if (Math.abs(dx) > 50) show(index + (dx < 0 ? 1 : -1));
    }
    if (e.touches.length === 0) touch = null;
  });

  window.addEventListener("resize", function () { if (dialog.open) resetZoom(); });
})();
