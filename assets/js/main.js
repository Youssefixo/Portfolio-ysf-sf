(function () {
  "use strict";

  var root = document.documentElement;
  var body = document.body;
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  var EMAIL = "youssefsaaf2007@gmail.com";
  var WHATSAPP = "https://wa.me/212721662591";

  function icon(name) {
    return '<svg class="icon" aria-hidden="true"><use href="#i-' + name + '"></use></svg>';
  }

  /* ---------- Header state ---------- */

  var header = document.querySelector("[data-header]");

  function updateHeader() {
    if (!header) return;
    header.classList.toggle("is-scrolled", window.scrollY > 8);
  }

  updateHeader();
  window.addEventListener("scroll", updateHeader, { passive: true });

  /* ---------- Current year ---------- */

  document.querySelectorAll("[data-year]").forEach(function (el) {
    el.textContent = String(new Date().getFullYear());
  });

  /* ---------- Theme ---------- */

  var themeMeta = document.querySelector('meta[name="theme-color"]');
  var themeButtons = Array.prototype.slice.call(document.querySelectorAll(".theme-toggle"));

  function currentTheme() {
    return root.getAttribute("data-theme") === "light" ? "light" : "dark";
  }

  function syncThemeUI(theme) {
    var next = theme === "dark" ? "light" : "dark";
    var label = "Switch to " + next + " theme";
    themeButtons.forEach(function (button) {
      button.setAttribute("aria-label", label);
      button.setAttribute("title", label);
    });
    if (themeMeta) {
      themeMeta.setAttribute("content", theme === "dark" ? "#07110c" : "#f2f1eb");
    }
  }

  syncThemeUI(currentTheme());

  themeButtons.forEach(function (button) {
    button.addEventListener("click", function () {
      var theme = currentTheme() === "dark" ? "light" : "dark";
      root.setAttribute("data-theme", theme);
      try {
        window.localStorage.setItem("ysf-theme", theme);
      } catch (error) {
        /* Storage may be unavailable in private contexts. */
      }
      syncThemeUI(theme);
    });
  });

  /* ---------- Mobile navigation ---------- */

  var navToggle = document.querySelector(".nav-toggle");
  var mobileMenu = document.querySelector("[data-mobile-menu]");
  var navScrim = document.querySelector("[data-nav-scrim]");
  var mobileLinks = mobileMenu ? Array.prototype.slice.call(mobileMenu.querySelectorAll("a")) : [];

  function setNav(open, returnFocus) {
    if (!navToggle || !mobileMenu || !navScrim) return;
    body.classList.toggle("is-nav-open", open);
    navToggle.setAttribute("aria-expanded", String(open));
    navToggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    mobileMenu.setAttribute("aria-hidden", String(!open));
    navScrim.hidden = !open;

    if (open) {
      window.setTimeout(function () {
        if (mobileLinks[0]) mobileLinks[0].focus();
      }, 180);
    } else if (returnFocus) {
      navToggle.focus();
    }
  }

  if (navToggle && mobileMenu && navScrim) {
    navToggle.addEventListener("click", function () {
      setNav(navToggle.getAttribute("aria-expanded") !== "true", false);
    });

    navScrim.addEventListener("click", function () {
      setNav(false, false);
    });

    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && body.classList.contains("is-nav-open")) {
        setNav(false, true);
      }
    });

    window.addEventListener("resize", function () {
      if (window.innerWidth > 960 && body.classList.contains("is-nav-open")) {
        setNav(false, false);
      }
    });
  }

  /* ---------- Page transitions ---------- */

  document.addEventListener("click", function (event) {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

    var link = event.target.closest ? event.target.closest("a[href]") : null;
    if (!link) return;
    if (link.target === "_blank" || link.hasAttribute("download")) return;

    var rawHref = link.getAttribute("href");
    if (!rawHref || rawHref.charAt(0) === "#") return;
    if (/^(mailto:|tel:|https?:|javascript:)/i.test(rawHref)) return;
    if (/\.(pdf|webp|png|jpe?g|svg|zip)$/i.test(rawHref)) return;

    var url;
    try {
      url = new URL(link.href, window.location.href);
    } catch (error) {
      return;
    }

    if (url.origin !== window.location.origin) return;
    if (url.pathname === window.location.pathname && url.search === window.location.search) return;
    if (reduceMotion.matches) return;

    event.preventDefault();
    body.classList.add("is-leaving");
    window.setTimeout(function () {
      window.location.href = url.href;
    }, 170);
  });

  window.addEventListener("pageshow", function () {
    body.classList.remove("is-leaving");
  });

  /* ---------- Reveal on scroll ---------- */

  var revealElements = Array.prototype.slice.call(document.querySelectorAll("[data-reveal]"));

  if (revealElements.length) {
    if ("IntersectionObserver" in window && !reduceMotion.matches) {
      var revealObserver = new IntersectionObserver(
        function (entries, observer) {
          entries.forEach(function (entry) {
            if (!entry.isIntersecting) return;
            entry.target.classList.add("is-visible");
            observer.unobserve(entry.target);
          });
        },
        { threshold: 0.12, rootMargin: "0px 0px -7% 0px" }
      );
      revealElements.forEach(function (el) {
        revealObserver.observe(el);
      });
    } else {
      revealElements.forEach(function (el) {
        el.classList.add("is-visible");
      });
    }
  }

  /* ---------- Interactive experience timeline ---------- */

  var timelineItems = Array.prototype.slice.call(document.querySelectorAll(".timeline-item"));

  function setTimelineItem(item, open) {
    var trigger = item.querySelector(".timeline-trigger");
    var panel = item.querySelector(".timeline-panel");
    if (!trigger || !panel) return;
    item.classList.toggle("is-open", open);
    trigger.setAttribute("aria-expanded", String(open));
    panel.setAttribute("aria-hidden", String(!open));
    if (open) {
      panel.removeAttribute("inert");
    } else {
      panel.setAttribute("inert", "");
    }
  }

  timelineItems.forEach(function (item) {
    var trigger = item.querySelector(".timeline-trigger");
    if (!trigger) return;

    trigger.addEventListener("click", function () {
      var willOpen = !item.classList.contains("is-open");
      if (willOpen) {
        timelineItems.forEach(function (other) {
          if (other !== item && other.classList.contains("is-open")) {
            setTimelineItem(other, false);
          }
        });
      }
      setTimelineItem(item, willOpen);
    });
  });

  /* ---------- Projects: filtering & details dialog ---------- */

  var projectData = {
    sports: {
      no: "01",
      title: "Sports E-commerce",
      type: "E-commerce website",
      lead: "An online sports store for sportswear and equipment. The project brings a product catalog, category browsing and a shopping cart together with a MySQL database behind it.",
      highlights: ["Product catalog", "Category browsing", "Shopping cart", "Database integration"],
      tech: ["HTML", "CSS", "JavaScript", "PHP", "MySQL"],
      note: "Live demo and GitHub links are not published yet. If you would like a walkthrough of the build, send me a message and I will be glad to talk you through it."
    },
    landing: {
      no: "02",
      title: "Landing Page",
      type: "Website",
      lead: "A modern, responsive landing page designed to present a clear message and guide visitors toward one focused action.",
      highlights: ["Modern, focused layout", "Responsive across screen sizes", "Built with HTML, CSS and JavaScript"],
      tech: ["HTML", "CSS", "JavaScript"],
      note: "Live demo and GitHub links are not published yet. Feel free to ask about the design and build process."
    },
    dashboard: {
      no: "03",
      title: "Dashboard UI",
      type: "Dashboard",
      lead: "A modern dashboard interface for displaying and organizing information, with a layout built to keep data easy to scan and act on.",
      highlights: ["Organized information layout", "Modern interface design", "Responsive, component-based structure"],
      tech: ["HTML", "CSS", "JavaScript"],
      note: "Live demo and GitHub links are not published yet. Get in touch if you would like to know more about this interface."
    }
  };

  var dialog = document.getElementById("project-dialog");
  var dialogContent = document.getElementById("dialog-content");
  var dialogTrigger = null;

  function renderProject(id) {
    var project = projectData[id];
    if (!project || !dialogContent) return false;

    var subject = "Project question: " + project.title;
    var mailto =
      "mailto:" +
      EMAIL +
      "?subject=" +
      encodeURIComponent(subject) +
      "&body=" +
      encodeURIComponent("Hi Youssef,\n\nI'd like to know more about the " + project.title + " project.\n\n");

    dialogContent.innerHTML =
      '<div class="dialog-kicker">' +
      '<span class="project-no">Project ' +
      project.no +
      "</span>" +
      '<span class="chip">' +
      project.type +
      "</span>" +
      "</div>" +
      '<h2 class="dialog-title" id="dialog-title">' +
      project.title +
      "</h2>" +
      '<p class="dialog-lead">' +
      project.lead +
      "</p>" +
      '<div class="dialog-section">' +
      "<h3>Highlights</h3>" +
      '<ul class="dialog-features">' +
      project.highlights
        .map(function (item) {
          return "<li>" + icon("check") + "<span>" + item + "</span></li>";
        })
        .join("") +
      "</ul>" +
      "</div>" +
      '<div class="dialog-section">' +
      "<h3>Built with</h3>" +
      '<div class="tag-row">' +
      project.tech
        .map(function (item) {
          return '<span class="tag">' + item + "</span>";
        })
        .join("") +
      "</div>" +
      "</div>" +
      '<div class="dialog-status">' +
      icon("info") +
      "<span>" +
      project.note +
      "</span>" +
      "</div>" +
      '<div class="dialog-actions">' +
      '<a class="btn btn--primary" href="' +
      mailto +
      '">Ask about this project ' +
      icon("arrow-up-right") +
      "</a>" +
      '<button class="btn btn--outline" type="button" data-dialog-close>Close</button>' +
      "</div>";

    return true;
  }

  function openProject(id, trigger) {
    if (!dialog || !renderProject(id)) return;
    dialogTrigger = trigger || null;
    if (typeof dialog.showModal === "function") {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute("open", "");
    }
    body.classList.add("dialog-open");
    var closeButton = dialog.querySelector(".dialog-close");
    if (closeButton) closeButton.focus();
  }

  function closeProject() {
    if (!dialog || !dialog.hasAttribute("open")) return;
    if (typeof dialog.close === "function") {
      dialog.close();
    } else {
      dialog.removeAttribute("open");
      body.classList.remove("dialog-open");
    }
  }

  if (dialog && dialogContent) {
    document.addEventListener("click", function (event) {
      var opener = event.target.closest ? event.target.closest("[data-project-open]") : null;
      if (opener) {
        openProject(opener.getAttribute("data-project-open"), opener);
        return;
      }
      if (event.target.closest && event.target.closest("[data-dialog-close]")) {
        closeProject();
      }
    });

    dialog.addEventListener("click", function (event) {
      if (event.target === dialog) closeProject();
    });

    dialog.addEventListener("close", function () {
      body.classList.remove("dialog-open");
      if (dialogTrigger && document.contains(dialogTrigger)) {
        dialogTrigger.focus();
      }
    });
  }

  var filterButtons = Array.prototype.slice.call(document.querySelectorAll("[data-filter]"));
  var projectCards = Array.prototype.slice.call(document.querySelectorAll(".project-card[data-category]"));
  var projectCount = document.querySelector("[data-project-count]");

  function applyFilter(filter) {
    var shown = 0;
    filterButtons.forEach(function (button) {
      button.setAttribute("aria-pressed", String(button.getAttribute("data-filter") === filter));
    });
    projectCards.forEach(function (card) {
      var visible = filter === "all" || card.getAttribute("data-category") === filter;
      card.hidden = !visible;
      if (visible) shown += 1;
    });
    if (projectCount) {
      projectCount.textContent = "Showing " + shown + (shown === 1 ? " project" : " projects");
    }
  }

  if (filterButtons.length && projectCards.length) {
    filterButtons.forEach(function (button) {
      button.addEventListener("click", function () {
        applyFilter(button.getAttribute("data-filter"));
      });
    });
  }

  if (projectCards.length && window.location.hash) {
    var hashTarget = null;
    try {
      hashTarget = document.getElementById(window.location.hash.slice(1));
    } catch (error) {
      hashTarget = null;
    }
    if (hashTarget && hashTarget.classList.contains("project-card")) {
      if (filterButtons.length) applyFilter("all");
      window.setTimeout(function () {
        hashTarget.classList.add("is-target");
        hashTarget.scrollIntoView({ behavior: reduceMotion.matches ? "auto" : "smooth", block: "center" });
        window.setTimeout(function () {
          hashTarget.classList.remove("is-target");
        }, 2600);
      }, 260);
    }
  }

  /* ---------- Contact form ---------- */

  var form = document.querySelector("[data-contact-form]");

  if (form) {
    var fields = {
      name: form.querySelector("#contact-name"),
      email: form.querySelector("#contact-email"),
      subject: form.querySelector("#contact-subject"),
      message: form.querySelector("#contact-message")
    };
    var statusBox = form.querySelector("[data-form-status]");
    var counter = form.querySelector("[data-message-count]");
    var touched = {};
    var emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

    function validateField(key) {
      var el = fields[key];
      var value = el ? el.value.trim() : "";
      var message = "";

      if (key === "name" && value.length < 2) {
        message = "Please enter your name (at least 2 characters).";
      } else if (key === "email" && !emailPattern.test(value)) {
        message = "Please enter a valid email address.";
      } else if (key === "subject" && !value) {
        message = "Please choose a subject.";
      } else if (key === "message" && value.length < 20) {
        message = "Please add a little more detail (at least 20 characters).";
      }

      var wrapper = el.closest(".field");
      var error = wrapper ? wrapper.querySelector(".field-error") : null;
      if (wrapper) wrapper.classList.toggle("is-invalid", Boolean(message));
      el.setAttribute("aria-invalid", message ? "true" : "false");
      if (error) error.textContent = message;

      return !message;
    }

    function validateAll() {
      var firstInvalid = null;
      Object.keys(fields).forEach(function (key) {
        touched[key] = true;
        var valid = validateField(key);
        if (!valid && !firstInvalid) firstInvalid = fields[key];
      });
      return firstInvalid;
    }

    function updateCounter() {
      if (!counter || !fields.message) return;
      var length = fields.message.value.length;
      counter.textContent = length + " / 1000";
      counter.classList.toggle("is-near", length > 900);
    }

    Object.keys(fields).forEach(function (key) {
      var el = fields[key];
      if (!el) return;
      el.addEventListener("blur", function () {
        touched[key] = true;
        validateField(key);
      });
      el.addEventListener("input", function () {
        if (touched[key]) validateField(key);
      });
      el.addEventListener("change", function () {
        if (touched[key]) validateField(key);
      });
    });

    if (fields.message) {
      fields.message.addEventListener("input", updateCounter);
      updateCounter();
    }

    form.addEventListener("submit", function (event) {
      event.preventDefault();
      if (statusBox) {
        statusBox.classList.remove("is-visible");
        statusBox.innerHTML = "";
      }

      var firstInvalid = validateAll();
      if (firstInvalid) {
        firstInvalid.focus();
        return;
      }

      var name = fields.name.value.trim();
      var email = fields.email.value.trim();
      var topic = fields.subject.value;
      var message = fields.message.value.trim();

      var subject = "Portfolio enquiry — " + topic + " — " + name;
      var body =
        "Hi Youssef,\n\n" +
        message +
        "\n\n—\n" +
        name +
        "\n" +
        email;
      var mailto =
        "mailto:" +
        EMAIL +
        "?subject=" +
        encodeURIComponent(subject) +
        "&body=" +
        encodeURIComponent(body);
      var whatsappText =
        "Hi Youssef, I'm " + name + " (" + email + ").\n\nTopic: " + topic + "\n\n" + message;
      var whatsappUrl = WHATSAPP + "?text=" + encodeURIComponent(whatsappText);

      if (statusBox) {
        statusBox.innerHTML =
          "<strong>Your email app is opening with the message ready to send.</strong>" +
          "Nothing has been sent yet — press send in your email app to finish. If nothing opened, use one of these options:" +
          '<div class="form-status__links">' +
          '<a href="' +
          mailto +
          '">Open the email draft ' +
          icon("arrow-up-right") +
          "</a>" +
          '<a href="' +
          whatsappUrl +
          '" target="_blank" rel="noopener noreferrer">Send on WhatsApp ' +
          icon("arrow-up-right") +
          "</a>" +
          "</div>";
        statusBox.classList.add("is-visible");
      }

      window.location.href = mailto;
    });
  }

  /* ---------- Copy email ---------- */

  var copyButtons = Array.prototype.slice.call(document.querySelectorAll("[data-copy]"));
  var copyStatus = document.querySelector("[data-copy-status]");

  function legacyCopy(text) {
    var area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    var copied = false;
    try {
      copied = document.execCommand("copy");
    } catch (error) {
      copied = false;
    }
    document.body.removeChild(area);
    return copied;
  }

  function announceCopy(button, success) {
    if (copyStatus) {
      copyStatus.textContent = success ? "Email address copied to clipboard." : "Could not copy automatically — please select the address.";
    }
    if (!success) return;
    button.classList.add("is-copied");
    button.setAttribute("aria-label", "Email address copied");
    window.setTimeout(function () {
      button.classList.remove("is-copied");
      button.setAttribute("aria-label", "Copy email address");
    }, 1900);
  }

  copyButtons.forEach(function (button) {
    button.addEventListener("click", function () {
      var text = button.getAttribute("data-copy") || EMAIL;
      if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(text).then(
          function () {
            announceCopy(button, true);
          },
          function () {
            announceCopy(button, legacyCopy(text));
          }
        );
      } else {
        announceCopy(button, legacyCopy(text));
      }
    });
  });
})();
