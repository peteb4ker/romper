// Theme button, download button and the manual's "On this page" list. The
// theme itself is set in _layouts/default.html, before the page draws.
(function () {
  const root = document.documentElement;
  const darkSystem = matchMedia("(prefers-color-scheme: dark)");

  function savedTheme() {
    try {
      return localStorage.getItem("romper-theme");
    } catch {
      return null; // storage is blocked
    }
  }

  function showTheme(dark) {
    root.classList.toggle("dark", dark);
    document
      .getElementById("theme-toggle")
      .setAttribute("aria-pressed", String(dark));
    // Screenshots follow the page's theme, not only the system's
    for (const source of document.querySelectorAll(".shot-dark")) {
      source.media = dark ? "all" : "not all";
    }
  }

  showTheme(root.classList.contains("dark"));
  darkSystem.addEventListener("change", () => {
    if (!savedTheme()) showTheme(darkSystem.matches);
  });
  document.getElementById("theme-toggle").addEventListener("click", () => {
    const dark = !root.classList.contains("dark");
    showTheme(dark);
    try {
      localStorage.setItem("romper-theme", dark ? "dark" : "light");
    } catch {
      // The choice lasts until the page closes
    }
  });

  // Offer the visitor's own system; phones and others go to the list
  function visitorOs() {
    const agent = navigator.userAgent;
    if (/Android|iPhone|iPad|Mobile/.test(agent)) return null;
    // An iPad says it's a Mac, but a Mac has no touch screen
    if (/Mac/.test(agent)) return navigator.maxTouchPoints > 1 ? null : "macOS";
    if (/Windows/.test(agent)) return "Windows";
    return /Linux/.test(agent) ? "Linux" : null;
  }

  const button = document.getElementById("hero-download");
  const os = button && visitorOs();
  if (os) {
    // Linux comes in several packages, so it goes to the list
    if (os !== "Linux") {
      button.href = document.querySelector(`[data-os="${os}"]`).href;
    }
    button.textContent = `Download for ${os}`;
  }

  const nav = document.getElementById("manual-nav");
  if (nav) {
    const wide = matchMedia("(min-width: 900px)");
    const fold = () => {
      nav.open = wide.matches;
    };
    fold();
    wide.addEventListener("change", fold);
    listHeadings();
    for (const image of document.querySelectorAll("#prose p > img")) {
      if (image.complete) widenShot(image);
      else image.addEventListener("load", () => widenShot(image));
    }
  }

  // A screenshot shrunk to under half its size scrolls sideways instead
  function widenShot(image) {
    if (image.clientWidth * 2 >= image.naturalWidth) return;
    image.width = Math.round(image.naturalWidth * 0.75);
    image.parentElement.classList.add("wide-shot");
    image.parentElement.tabIndex = 0;
  }

  function listHeadings() {
    const toc = document.getElementById("toc");
    const headings = [...document.querySelectorAll("#prose h2, #prose h3")];
    if (headings.length < 3) return;
    const links = headings.map((heading) => {
      const link = document.createElement("a");
      link.href = `#${heading.id}`;
      link.textContent = heading.textContent;
      if (heading.tagName === "H3") link.className = "toc-sub";
      return link;
    });
    toc.querySelector("nav").append(...links);
    toc.hidden = false;
    const beside = matchMedia("(min-width: 1200px)");
    const fold = () => {
      toc.open = beside.matches;
    };
    fold();
    beside.addEventListener("change", fold);

    // Mark the section being read
    let marked = null;
    const mark = () => {
      const passed = headings.filter(
        (heading) => heading.getBoundingClientRect().top < 120,
      );
      const link = links[Math.max(0, passed.length - 1)];
      if (link === marked) return;
      marked?.removeAttribute("aria-current");
      link.setAttribute("aria-current", "true");
      marked = link;
      if (beside.matches) {
        toc.scrollTop = link.offsetTop - toc.clientHeight / 2;
      }
    };
    mark();
    addEventListener("scroll", mark, { passive: true });
  }
})();
