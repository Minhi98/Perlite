/// <reference path="jquery.min.js" />

/*!
  * Perlite (https://github.com/secure-77/Perlite)
  * Author: sec77 (https://secure77.de)
  * Licensed under MIT (https://github.com/secure-77/Perlite/blob/main/LICENSE)
*/


//// load default settings


// define home file
var homeFile = "README";

if ($('#index').data('option')) {
  homeFile = $('#index').data('option');
}

// define uri path
var uriPath = '/'

if ($('#uri_path').data('option')) {
  uriPath = $('#uri_path').data('option');
}

// disable pophovers
if ($('#disablePopHovers').data('option') == true && localStorage.getItem("disablePopUp") === null) {

  $('#disablePopUp').addClass('is-enabled')
  localStorage.setItem('disablePopUp', 'true');

}

// show toc
if ($('#showTOC').data('option') == false || localStorage.getItem("showTOC") === false) {

  localStorage.setItem("showTOC", "false")
  $('#outline').css('display', 'none')
}

if ($('#showLocalGraph').data('option') == false || localStorage.getItem("showLocalGraph") === false) {

  localStorage.setItem("showLocalGraph", "false")
  $('#localGraph').css('display', 'none')
}


/**
 * unslugURL
 * @param {String} targetPath
 */
function unslugURL(targetPath) {

  // "/Folder/Note/" is the same page as "/Folder/Note"
  if (targetPath.length > 1) {
    targetPath = targetPath.replace(/\/+$/, '');
  }

  decodedURI = decodeURIComponent(targetPath);
  decodedURI = decodedURI.replaceAll('-', ' ')
  decodedURI = decodedURI.replaceAll('~', '-')
  decodedURI = decodedURI.replaceAll('%80', '~')

  // when perlite is in subdirectory remove it for content retrieval 
  if (decodedURI.startsWith(uriPath)) {
    decodedURI = decodedURI.substring(uriPath.length - 1)
  }

  return decodedURI;
}

/**
 * slugURL
 * @param {String} targetPath
 */
function slugURL(targetPath) {

  encodedURI = decodeURIComponent(targetPath)
  encodedURI = encodedURI.replaceAll('~', '%2580')
  encodedURI = encodedURI.replaceAll('-', '~')
  encodedURI = encodedURI.replaceAll(' ', '-')

  // remove absolute path
  if (encodedURI.substring(0, 1) == '/') {
    encodedURI = encodedURI.substring(1)
  }

  // when perlite is in subdirectory remove it for content retrieval 
  if (encodedURI.startsWith(uriPath)) {
    encodedURI = encodedURI.substring(uriPath.length - 1)
  }


  return encodedURI;
}



/**
 * scroll to anchor
 * @param {String} aid
 */
function scrollToAnchor(aid, instant) {
  var target = findAnchorTarget(aid);
  if (!target) {
    return false;
  }
  target.scrollIntoView({ behavior: instant ? 'auto' : 'smooth', block: 'start' });
  return true;
}

/**
 * find the element a #hash points to in the note: an exact id / name first
 * (footnotes, copied heading links), then a heading whose text matches.
 * Heading matching ignores case, spaces, "-" and "_" (links use "My-Header",
 * the outline uses "My_Header", copied links "my-header", Obsidian "My%20Header").
 * @param {String} aid
 */
function normalizeAnchor(text) {
  return text.replace(/[\s_-]+/g, ' ').trim().toLowerCase();
}

function looseAnchor(text) {
  return normalizeAnchor(text).replace(/[^\p{L}\p{N} ]/gu, '').replace(/\s+/g, ' ').trim();
}

function findAnchorTarget(aid, rootEl) {
  var raw = String(aid || '').replace(/^#/, '');
  try {
    raw = decodeURIComponent(raw);
  } catch (e) { }
  var root = rootEl || document.getElementById('mdContent');
  if (!raw || !root) {
    return null;
  }
  var findId = function (id) {
    return Array.from(root.querySelectorAll('[id]')).find(function (el) { return el.id === id; }) || null;
  };
  // nested heading links ([[Page#Chapter#Section]]) go to the last heading
  if (raw.indexOf('#') !== -1 && !findId(raw)) {
    raw = raw.split('#').filter(Boolean).pop() || raw;
  }

  var byId = findId(raw);
  if (byId) {
    return byId;
  }
  var named = Array.from(root.querySelectorAll('a[name]')).find(function (a) {
    return a.getAttribute('name') === raw;
  });
  if (named) {
    return named.closest('h1, h2, h3, h4, h5, h6') || named;
  }

  // headings of this note first, then ones inside embedded notes
  var headings = Array.from(root.querySelectorAll('h1, h2, h3, h4, h5, h6'));
  headings.sort(function (a, b) {
    return (a.closest('.markdown-embed') ? 1 : 0) - (b.closest('.markdown-embed') ? 1 : 0);
  });
  var headingText = function (h) {
    var copy = h.cloneNode(true);
    copy.querySelectorAll('.copy-icon').forEach(function (c) { c.remove(); });
    return copy.textContent;
  };
  var want = normalizeAnchor(raw);
  var match = headings.find(function (h) { return normalizeAnchor(headingText(h)) === want; });
  if (!match) {
    want = looseAnchor(raw);
    match = want ? headings.find(function (h) { return looseAnchor(headingText(h)) === want; }) : null;
  }
  return match || null;
}


/**
 * page preview on hover (internal links), like Obsidian: opens next to the link
 * after a short delay, stays open while the mouse is on the link or the preview,
 * and a link to a heading shows only that section
 */
var perliteHover = { link: null, token: 0, showTimer: null, hideTimer: null };

/**
 * reduce a rendered note to the section an anchor points to: the heading and
 * everything up to the next heading of the same or a higher level
 * @param {Element} container
 * @param {String} anchor
 * @returns {Boolean} true if a section was found
 */
function showOnlySection(container, anchor) {
  if (!container) {
    return false;
  }
  var target = findAnchorTarget(anchor, container);
  if (!target || !/^H[1-6]$/.test(target.tagName)) {
    return false;
  }
  var level = parseInt(target.tagName.substring(1));
  // the preview starts with this heading: no space above it (see perlite.css)
  target.classList.add('perlite-section-start');
  var keep = [target];
  for (var el = target.nextElementSibling; el; el = el.nextElementSibling) {
    if (/^H[1-6]$/.test(el.tagName) && parseInt(el.tagName.substring(1)) <= level) {
      break;
    }
    keep.push(el);
  }
  // keep the hidden note info (title, word count) for the preview title
  var info = Array.from(container.children).filter(function (el) {
    return el.querySelector && (el.querySelector('.mdTitleHide') || el.classList.contains('perlite-note-title'));
  });
  container.replaceChildren.apply(container, info.concat(keep));
  return true;
}

function hoverPopoverEnabled() {
  return !$('.disablePopUp').hasClass('is-enabled') && $(window).width() >= 990;
}

function hideHoverPopover() {
  clearTimeout(perliteHover.showTimer);
  clearTimeout(perliteHover.hideTimer);
  perliteHover.token++;
  perliteHover.link = null;
  $('.popover.hover-popover').css('display', 'none');
}

function scheduleHideHoverPopover() {
  clearTimeout(perliteHover.showTimer);
  clearTimeout(perliteHover.hideTimer);
  perliteHover.hideTimer = setTimeout(hideHoverPopover, 300);
}

/**
 * show the preview below the hovered link (above it when there's no room),
 * kept inside the window
 */
function showHoverPopover() {
  var link = perliteHover.link;
  var pop = $('.popover.hover-popover');
  if (!link || !link.isConnected) {
    return;
  }
  // the title gets the same box as the page's title (themes style that one only)
  var pageTitle = $('.inline-title').not('.pophover-title').filter(':visible').first();
  if (pageTitle.length) {
    pop.find('.pophover-title').css('padding', pageTitle.css('padding'));
  }
  var embed = pop.children('.markdown-embed');
  embed.css('max-height', '');
  pop.css({ display: 'flex', visibility: 'hidden', top: 0, left: 0 });
  embed.scrollTop(0);
  var margin = 8, gap = 6;
  var r = link.getBoundingClientRect();
  var w = pop.outerWidth(), h = pop.outerHeight();
  var vw = window.innerWidth, vh = window.innerHeight;
  var left = Math.min(r.left, vw - w - margin);
  var below = vh - margin - (r.bottom + gap), above = r.top - gap - margin;
  var top;
  if (h <= below) {
    top = r.bottom + gap;
  } else if (h <= above) {
    top = r.top - gap - h;
  } else {
    // too tall for either side: shrink it (it scrolls) on the roomier side
    var room = Math.max(below, above, 100);
    embed.css('max-height', room - (h - embed.outerHeight()) + 'px');
    h = pop.outerHeight();
    top = below >= above ? r.bottom + gap : Math.max(margin, r.top - gap - h);
  }
  pop.css({ top: top + 'px', left: Math.max(margin, left) + 'px', visibility: '' });
}

/**
 * the note (and heading) an internal link points to
 * @param {Element} link
 */
function hoverTargetOf(link) {
  var href = link.getAttribute('href') || '';
  if (!href) {
    return null;
  }
  var url;
  try {
    url = new URL(link.href);
  } catch (e) {
    return null;
  }
  if (url.origin !== location.origin) {
    return null;
  }
  var path;
  if (href.charAt(0) === '#') {
    // same-page link: the note that is open
    path = $("#mdContent div.mdTitleHide").first().text();
  } else if (url.searchParams.has('link')) {
    path = url.searchParams.get('link');
  } else {
    path = unslugURL(url.pathname);
  }
  if (!path || path === '/') {
    return null;
  }
  return { path: encodeURIComponent(path), anchor: url.hash };
}

$(document).on('mouseenter', '.internal-link', function () {
  if ($(this).closest('.hover-popover, #popUp, .modal-container').length || !hoverPopoverEnabled()) {
    return;
  }
  var link = this;
  clearTimeout(perliteHover.hideTimer);
  if (perliteHover.link === link && $('.popover.hover-popover').css('display') !== 'none') {
    return;
  }
  clearTimeout(perliteHover.showTimer);
  perliteHover.showTimer = setTimeout(function () {
    var target = hoverTargetOf(link);
    if (!target) {
      return;
    }
    perliteHover.token++;
    perliteHover.link = link;
    getContent(target.path, false, 'hover', target.anchor);
  }, 300);
});

$(document).on('mouseleave', '.internal-link', function () {
  if ($(this).closest('.hover-popover').length) {
    return;
  }
  clearTimeout(perliteHover.showTimer);
  if (perliteHover.link) {
    scheduleHideHoverPopover();
  }
});

$(document).on('mouseenter', '.popover.hover-popover', function () {
  clearTimeout(perliteHover.hideTimer);
});

$(document).on('mouseleave', '.popover.hover-popover', scheduleHideHoverPopover);

// a click (following a link, or anywhere else) closes the preview
$(document).on('mousedown', function (e) {
  if (perliteHover.link && !$(e.target).closest('.popover.hover-popover').length) {
    hideHoverPopover();
  }
});


/**
 * lists like Obsidian's reading view: <ul class="has-list-bullet"> and a
 * <span class="list-bullet"> in each item, which Obsidian's and the themes'
 * bullet styles use (e.g. Elysian's dashes); task items keep it hidden
 */
function obsidianListMarkup(root) {
  if (!root) {
    return;
  }
  root.querySelectorAll('ul').forEach(function (ul) {
    if (ul.closest('.perlite-leaflet, .leaflet-container')) {
      return;
    }
    ul.classList.add('has-list-bullet');
    Array.from(ul.children).forEach(function (li) {
      if (li.tagName !== 'LI' || (li.firstElementChild && li.firstElementChild.classList.contains('list-bullet'))) {
        return;
      }
      var bullet = document.createElement('span');
      bullet.className = 'list-bullet';
      li.insertBefore(bullet, li.firstChild);
    });
  });
}

/**
 * Dataview (when enabled in the vault): inline fields are shown like Dataview's
 * reading view - [key:: value] as key and value, (key:: value) as the value
 * only, dates in Dataview's date format; a full-line "key:: value" stays as
 * written, like in Obsidian. Unconverted ```dataview / ```dataviewjs blocks
 * are hidden (Perlite can't run them; Dataview Serializer writes their results
 * into the note instead).
 * Matching follows Dataview's extractInlineFields() (MIT, blacksmithgu).
 */
var perliteDataviewSettings;

function dataviewSettings() {
  if (perliteDataviewSettings === undefined) {
    var raw = $('#dataview_settings').attr('data-option');
    try {
      perliteDataviewSettings = raw ? JSON.parse(raw) : null;
    } catch (e) {
      perliteDataviewSettings = null;
    }
  }
  return perliteDataviewSettings;
}

function dataviewFindClosing(line, start, open, close) {
  var nesting = 0;
  var escaped = false;
  for (var index = start; index < line.length; index++) {
    var char = line.charAt(index);
    if (char == "\\") {
      escaped = !escaped;
      continue;
    }
    if (escaped) {
      escaped = false;
      continue;
    }
    if (char == open) nesting++;
    else if (char == close) nesting--;
    if (nesting < 0) return { value: line.substring(start, index).trim(), endIndex: index + 1 };
    escaped = false;
  }
  return undefined;
}

function dataviewExtractInlineFields(line) {
  var wrappers = { "[": "]", "(": ")" };
  var fields = [];
  Object.keys(wrappers).forEach(function (open) {
    var found = line.indexOf(open);
    while (found >= 0) {
      var field = null;
      var sep = line.indexOf("::", found + 1);
      if (sep >= 0) {
        var key = line.substring(found + 1, sep).trim();
        if (!/[\[\]\(\)]/.test(key)) {
          var value = dataviewFindClosing(line, sep + 2, open, wrappers[open]);
          if (value) {
            field = { key: key, value: value.value, start: found, end: value.endIndex, wrapping: open };
          }
        }
      }
      if (!field) {
        found = line.indexOf(open, found + 1);
        continue;
      }
      fields.push(field);
      found = line.indexOf(open, field.end);
    }
  });
  fields.sort(function (a, b) { return a.start - b.start; });
  var filtered = [];
  fields.forEach(function (f) {
    if (!filtered.length || filtered[filtered.length - 1].end < f.start) filtered.push(f);
  });
  return filtered;
}

// Dataview's canonicalizeVarName(): lower case, spaces -> "-", other symbols dropped
function dataviewCanonicalKey(name) {
  return String(name).replace(/<[^>]*>/g, '').toLocaleLowerCase()
    .replace(/\s/g, '-').replace(/[^0-9\p{L}\p{Extended_Pictographic}_-]/gu, '');
}

// a subset of Luxon's toFormat() tokens (Dataview's date settings use them)
function dataviewFormatDate(date, format) {
  var months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var pad = function (n, l) { return String(n).padStart(l || 2, '0'); };
  var h12 = date.getHours() % 12 || 12;
  var tokens = {
    yyyy: pad(date.getFullYear(), 4), yy: pad(date.getFullYear() % 100), y: String(date.getFullYear()),
    MMMM: months[date.getMonth()], MMM: months[date.getMonth()].slice(0, 3), MM: pad(date.getMonth() + 1), M: String(date.getMonth() + 1),
    LLLL: months[date.getMonth()], LLL: months[date.getMonth()].slice(0, 3), LL: pad(date.getMonth() + 1), L: String(date.getMonth() + 1),
    dd: pad(date.getDate()), d: String(date.getDate()),
    EEEE: days[date.getDay()], EEE: days[date.getDay()].slice(0, 3),
    HH: pad(date.getHours()), H: String(date.getHours()), hh: pad(h12), h: String(h12),
    mm: pad(date.getMinutes()), m: String(date.getMinutes()), ss: pad(date.getSeconds()), s: String(date.getSeconds()),
    a: date.getHours() < 12 ? 'AM' : 'PM'
  };
  return format.replace(/'([^']*)'|yyyy|yy|y|MMMM|MMM|MM|M|LLLL|LLL|LL|L|dd|d|EEEE|EEE|HH|H|hh|h|mm|m|ss|s|a/g, function (t, literal) {
    return literal !== undefined ? literal : tokens[t];
  });
}

// an inline field value as Dataview shows it: dates in its date format,
// everything else as written
function dataviewValueHtml(value, settings) {
  var m = value.match(/^(\d{4})-(\d{2})(?:-(\d{2}))?(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/);
  if (!m) {
    return value;
  }
  var date;
  if (m[7]) {
    date = new Date(value);
  } else {
    date = new Date(+m[1], +m[2] - 1, m[3] ? +m[3] : 1, m[4] ? +m[4] : 0, m[5] ? +m[5] : 0, m[6] ? +m[6] : 0);
  }
  if (isNaN(date.getTime())) {
    return value;
  }
  var timeless = date.getHours() === 0 && date.getMinutes() === 0 && date.getSeconds() === 0;
  return $('<div>').text(dataviewFormatDate(date, timeless ? settings.defaultDateFormat : settings.defaultDateTimeFormat)).html();
}

function renderDataview(root) {
  var settings = dataviewSettings();
  if (!root || !settings) {
    return;
  }

  root.querySelectorAll('pre > code.language-dataview, pre > code.language-dataviewjs').forEach(function (code) {
    code.parentElement.classList.add('perlite-dataview-query');
  });

  if (!settings.prettyRenderInlineFields) {
    return;
  }

  // innermost containers first, so each field is replaced once
  var containers = Array.from(root.querySelectorAll('p, h1, h2, h3, h4, h5, h6, li, span, th, td')).reverse();
  containers.forEach(function (el) {
    if (el.closest('pre, code, .dataview.inline-field, .perlite-leaflet, .callout-icon')) {
      return;
    }
    var html = el.innerHTML;
    if (html.indexOf('::') === -1) {
      return;
    }
    // inline code is left alone
    var codes = [];
    html = html.replace(/<code[\s>][\s\S]*?<\/code>/g, function (c) {
      codes.push(c);
      return '\u0000' + (codes.length - 1) + '\u0000';
    });
    var fields = dataviewExtractInlineFields(html);
    if (!fields.length) {
      return;
    }
    for (var i = fields.length - 1; i >= 0; i--) {
      var f = fields[i];
      var keyAttr = $('<div>').text(f.key.replace(/<[^>]*>/g, '')).html().replace(/"/g, '&quot;');
      var normAttr = $('<div>').text(dataviewCanonicalKey(f.key)).html().replace(/"/g, '&quot;');
      var value = dataviewValueHtml(f.value, settings);
      var rendered;
      if (f.wrapping == '[') {
        rendered = '<span class="dataview inline-field"><span class="dataview inline-field-key" data-dv-key="' + keyAttr + '" data-dv-norm-key="' + normAttr + '">' + f.key + '</span>'
          + '<span class="dataview inline-field-value">' + value + '</span></span>';
      } else {
        rendered = '<span class="dataview inline-field"><span class="dataview inline-field-standalone-value" data-dv-key="' + keyAttr + '" data-dv-norm-key="' + normAttr + '">' + value + '</span></span>';
      }
      html = html.slice(0, f.start) + rendered + html.slice(f.end);
    }
    el.innerHTML = html.replace(/\u0000(\d+)\u0000/g, function (t, n) { return codes[+n]; });
  });
}


/**
 * get markdown content
 * @param {String} str
 * @param {Boolean} home
 * @param {Boolean} popHover
 * @param {String} anchor
 * @param {Object|null} highlight search term to mark in the document: { term, line, occurrence }
 */
function getContent(str, home = false, popHover = false, anchor = "", highlight = null) {

  // reset content if request is empty
  if (str.length == 0) {
    document.getElementById("mdContent").innerHTML = "";
    document.getElementsByClassName("modal-body")[0].innerHTML = "";
    return;
  } else {

    requestPath = uriPath + "content.php?mdfile=" + str;

    if (home) {
      if ($("div.no-mobile").css("display") == "none") {
        return
      }
      requestPath = uriPath + "content.php?home";

    }

    mdContent = $("#mdContent")[0]
    var hoverToken = perliteHover.token;


    $.ajax({
      url: requestPath, success: function (result) {

        if (popHover == false) {

          // a new page closes any open hover preview
          hideHoverPopover();

          // set content
          $("#mdContent").html(result);
          renderDataview($("#mdContent")[0]);
          obsidianListMarkup($("#mdContent")[0]);

          // cssclasses from the note's front matter -> page container (like Obsidian)
          var previewView = $("#mdContent").closest(".markdown-preview-view");
          previewView.removeClass(previewView.data("perliteCssclasses") || "");
          var noteClasses = $("#mdContent > .perlite-cssclasses").data("cssclasses") || "";
          previewView.addClass(noteClasses).data("perliteCssclasses", noteClasses);

          // set word and char count
          $("#wordCount").text($(".wordCount").text() + ' words');
          $("#charCount").text($(".charCount").text() + ' characters');

          // set Browser, document title and nav path
          var title = $("div.mdTitleHide").first().text();
          if (title) {

            //hrefTitle = '<a href=?link=' + encodeURIComponent(title) + '>' + title + '</a>'
            title = title.substring(1)
            var notePath = title; // full path in the vault, e.g. "Settings/The City/index"
            titleElements = title.split('/')
            var fileTitle = titleElements.splice(-1)[0]
            title = fileTitle.replace(/\.canvas$/i, '')
            parentTitle = titleElements.join(' / ')
            if (parentTitle) {
              parentTitle = parentTitle + ' / ';
            }

            // a "title" property in the note's front matter replaces the displayed
            // title (the URL, file tree and links keep the file name)
            var displayTitle = $("#mdContent > .perlite-note-title").attr("data-title");
            if (displayTitle) {
              title = displayTitle;
            }

            $("div.view-header-title-parent").text(parentTitle);
            $("div.view-header-title").text(title);
            $(".inline-title").text(title);

            $("title").text(title + ' - ' + $("p.vault").text() + ' - ' + $("p.perliteTitle").text());

            // set edit button url: the full path in the vault, not just the file name, so
            // notes with the same name (e.g. several index.md) open the right one
            // (canvas files keep their .canvas extension, which Obsidian needs)
            $('.clickable-icon.view-action[aria-label="Click to edit"]')
              .attr("href", "obsidian://open?vault=" + encodeURIComponent($("p.vault").text()) + "&file=" + encodeURIComponent(notePath))
          }

          // Outlines
          // built from the note's headings (including ones that contain links or
          // formatting) and the headings of embedded notes that are shown on the
          // page (an embed with ITS "no-h" / "no-h2"… hides them: not listed).
          // Headings inside [!infobox] callouts are left out: the infobox sits
          // beside the text, so they'd break the outline's order
          var toc = "";
          var level = 0;
          var escapeHtml = function (text) {
            return $('<div>').text(text).html().replace(/"/g, '&quot;');
          };
          var headingTitle = function (heading) {
            var copy = heading.cloneNode(true);
            copy.querySelectorAll('.copy-icon').forEach(function (c) { c.remove(); });
            return copy.textContent.trim();
          };
          // hidden by the theme (display: none on the heading or on an embed it's in)
          var hiddenInEmbed = function (heading) {
            for (var el = heading; el && el.id !== 'mdContent'; el = el.parentElement) {
              if ((el === heading || el.classList.contains('markdown-embed')) && getComputedStyle(el).display === 'none') {
                return true;
              }
            }
            return false;
          };

          var headings = Array.from(document.querySelectorAll('#mdContent h1, #mdContent h2, #mdContent h3, #mdContent h4, #mdContent h5, #mdContent h6'))
            .filter(function (heading) {
              return headingTitle(heading)
                && !heading.closest('.callout[data-callout="infobox" i]')
                && (!heading.closest('.markdown-embed') || !hiddenInEmbed(heading));
            });

          // anchors: the note's own headings keep "Heading_Text" (what links to
          // them use); an embedded heading with the same text gets "_2", "_3"…
          var usedAnchors = {};
          var anchors = new Map();
          headings.forEach(function (heading) {
            if (!heading.closest('.markdown-embed')) {
              var anchor = headingTitle(heading).replace(/ /g, "_");
              anchors.set(heading, anchor);
              usedAnchors[anchor] = true;
            }
          });
          headings.forEach(function (heading) {
            if (heading.closest('.markdown-embed')) {
              var base = headingTitle(heading).replace(/ /g, "_");
              var anchor = base;
              for (var n = 2; usedAnchors[anchor]; n++) {
                anchor = base + '_' + n;
              }
              anchors.set(heading, anchor);
              usedAnchors[anchor] = true;
            }
          });

          headings.forEach(function (heading) {
            var titleText = headingTitle(heading);
            var openLevel = parseInt(heading.tagName.substring(1));

            if (openLevel > level) {
              toc += (new Array(openLevel - level + 1)).join('<div class="tree-item tree-item-children">');
            } else if (openLevel < level) {
              toc += (new Array(level - openLevel + 1)).join("</div>");
            }

            level = openLevel;

            var anchor = anchors.get(heading);
            toc += '<div class="tree-item-self is-clickable toc-item"><a href="#' + escapeHtml(anchor) + '">' + escapeHtml(titleText)
              + '</a></div>';

            var hasName = Array.from(heading.querySelectorAll(':scope > a[name]')).some(function (a) { return a.getAttribute('name') === anchor; });
            if (!hasName) {
              var named = document.createElement('a');
              named.setAttribute('name', anchor);
              heading.insertBefore(named, heading.firstChild);
            }
          });

          if (level) {
            toc += (new Array(level + 1)).join("</div></div>");
          }

          // a canvas has no outline, headings belong to the embedded notes
          var isCanvas = $("#mdContent .perlite-canvas").length > 0;
          if (isCanvas) {
            toc = "";
          }

          // and no local graph, so collapse the right side-dock
          toggleCanvasSidedock(isCanvas);

          document.getElementById("toc").innerHTML = toc;


          // add Image Click popup
          $(".pop").on("click", function () {

            // an image inside a link ([![[img.png]]](Note.md)) follows the link
            if ($(this).closest("a").length) {
              return;
            }

            var path = $(this).find("img").attr("src");
            result = '<div class="modal-body imgModalBody"><img src="' + path + '" class="imagepreview"></div>';
            $("#img-content").html(result);
            $(".modal").css("width", "unset");
            $(".modal").css("height", "unset");
            $(".modal").css("max-width", "100%");
            $(".modal").css("max-height", "100%");
            $(".img-modal-title").text("Image preview");
            $("#img-modal").css("display", "flex");

            // fit the preview to the screen (CSS limits width and height), then
            // pin that width so the dialog shrinks around the image
            var previewImg = $("#img-content img.imagepreview")[0];
            if (previewImg) {
              window.fitImagePreview = function () {
                if (!previewImg.isConnected || $("#img-modal").css("display") === "none") {
                  return;
                }
                previewImg.style.width = "";
                var fittedWidth = previewImg.getBoundingClientRect().width;
                if (fittedWidth) {
                  previewImg.style.width = fittedWidth + "px";
                }
              };
              if (previewImg.complete) {
                window.fitImagePreview();
              } else {
                previewImg.onload = window.fitImagePreview;
              }
            }

          });


          // trigger graph render on side bar, with the vault's current links
          // draw the graph straight away with the data the page has, and again
          // only if the vault changed since (the layout carries over, so it
          // doesn't jump)
          renderGraph(false, str);
          var graphToken = ++graphRefreshToken;
          refreshGraphData().done(function (result, status, xhr) {
            if (graphToken === graphRefreshToken && xhr && xhr.status == 200 && xhr.getResponseHeader("X-Graph-Signature")) {
              renderGraph(false, str);
            }
          });

          //resize graph on windows rezise
          $(window).resize(function () {
            renderGraph(false, str, false);
          });


          // update the url
          if (home == false) {

            target = slugURL(str)
            window.history.pushState({}, "", location.protocol + '//' + location.host + uriPath + target + anchor);

          }

          // add Tag section: each tag of this note once (text and front matter,
          // not embedded notes or hover previews), case-insensitive like Obsidian
          $('#mytags').html("")
          var seenTags = {};
          $('#mdContent .tag').each(function () {
            if ($(this).closest('.markdown-embed').length) {
              return;
            }
            var label = $(this).text().trim();
            var key = label.toLowerCase();
            if (!label || seenTags[key]) {
              return;
            }
            seenTags[key] = true;
            $('#mytags').append($(this).clone().text(label).attr('href', '#' + label.replace(/^#/, '')), ' ');
          });

          // hide them when no tags are found
          if ($('#mytags').html() == "") {
            $('#tags_container').css('display', 'none')
          } else {
            $('#tags_container').css('display', 'block')
          }


          // on Tag click -> start search
          $('.tag').click(function (e) {

            e.preventDefault();

            target = $(e.target);
            $('.workspace-tab-header[data-type="search"]').click();
            $('*[type="search"]').val(this.text);
            search(this.text);

            // on mobile go to search
            if ($(window).width() < 990) {

              $('.workspace').addClass('is-left-sidedock-open');
              $('.mod-left-split').removeClass('is-sidedock-collapse');
              $('.mod-left').removeClass('is-collapsed');
              $('.workspace-ribbon.side-dock-ribbon.mod-left').css('display', 'flex');

            }

          });

          // Toogle Front Matter Meta Container
          $('.metadata-properties-heading').click(function (e) {

            e.preventDefault();

            if ($('.metadata-container').hasClass('is-collapsed')) {
              $('.metadata-container').removeClass('is-collapsed');
            } else {
              $('.metadata-container').addClass('is-collapsed');
            }

          });

          // Toogle Collapsable Callout Container
          // (whole title bar toggles like Obsidian; only this callout, not nested ones)
          $('.callout.is-collapsible > .callout-title').off('click.perliteCallout').on('click.perliteCallout', function (e) {

            // let links inside the title work normally
            if ($(e.target).closest('a').length) {
              return;
            }
            e.preventDefault();
            e.stopPropagation();

            var callout = $(this).parent();
            var collapsed = !callout.hasClass('is-collapsed');

            callout.toggleClass('is-collapsed', collapsed);
            callout.children('.callout-content').toggleClass('is-collapsed-callout', collapsed);
            $(this).children('.callout-fold').toggleClass('is-collapsed', collapsed);

          });

          //check setting if metadata is collapsed or not
          if ($('.metadataOption').hasClass('is-enabled')) {
            $('.metadata-properties-heading').trigger('click')
          }
          mdContent = $("#mdContent")[0]

        // handle pop up and hover
        } else {

          
          // a hover preview whose link is no longer hovered (or was replaced
          // by another one) is dropped
          if (popHover === 'hover' && hoverToken !== perliteHover.token) {
            return;
          }
          if (result.trim() == "") {
            return;
          }
          // set content
          $("#mdHoverContent").html(result);
          $("#popUpContent").html(result);
          renderDataview($("#mdHoverContent")[0]);
          renderDataview($("#popUpContent")[0]);
          obsidianListMarkup($("#mdHoverContent")[0]);
          obsidianListMarkup($("#popUpContent")[0]);

          // set title
          var title = $("#mdHoverContent div.mdTitleHide").first().text() || "";
          title = title.substring(1)
          titleElements = title.split('/')
          title = titleElements.splice(-1)[0].replace(/\.canvas$/i, '')
          var hoverDisplayTitle = $("#mdHoverContent > .perlite-note-title").attr("data-title");
          if (hoverDisplayTitle) {
            title = hoverDisplayTitle;
          }
          $(".inline-title.pophover-title").text(title);
          $(".popup-modal-title").text(title);

          // a link to a heading ([[Note#Heading]]) previews just that section,
          // like Obsidian (the whole note if the heading isn't found)
          var isSection = false;
          if (anchor) {
            isSection = showOnlySection($("#mdHoverContent")[0], anchor);
            showOnlySection($("#popUpContent")[0], anchor);
          }
          $('.popover.hover-popover').toggleClass('is-section', isSection);

          // show pophover
          if (popHover === 'hover') {
            showHoverPopover();
          }

          mdContent = $("#mdHoverContent")[0]

        }

        // highlight code
        hljs.highlightAll();

        var snippets = document.getElementsByTagName('pre');
        var numberOfSnippets = snippets.length;
        for (var i = 0; i < numberOfSnippets; i++) {
          //code = snippets[i].getElementsByTagName('code')[0].innerText;

          snippets[i].classList.add('hljs'); // append copy button to pre tag

          snippets[i].innerHTML = '<button class="copy-code-button">Copy</button>' + snippets[i].innerHTML; // append copy button

          snippets[i].getElementsByClassName('copy-code-button')[0].addEventListener("click", function () {
            this.innerText = 'Copying..';
            button = this;
            code = $(button).next()[0].innerText
            navigator.clipboard.writeText(code).then(function () {
              button.innerText = 'Copied!';
            }, function (err) {
              button.innerText = 'Cant Copy!';
              console.error('Async: Could not copy Code: ', err);
            });

            setTimeout(function () {
              button.innerText = 'Copy';
            }, 1000)

          });
        }


      // Add copyable anchors to all headings (h1–h6)
      document.querySelectorAll("h1, h2, h3, h4, h5, h6").forEach((heading) => {
        
        // Skip if heading already has a copy icon
        if (heading.querySelector(".copy-icon")) return;
        
        // Ensure each heading has an ID (generate one if missing)
        if (!heading.id) {
          let headingId = heading.textContent
            .trim()
            .toLowerCase()
            .replace(/\s+/g, "-")
            .replace(/[^\w-]/g, "");
          // don't reuse an id that already exists (e.g. a "Settings" heading
          // would hijack the #settings modal and break the cogwheel)
          if (headingId && document.getElementById(headingId)) {
            headingId = "h-" + headingId;
            let n = 2;
            while (document.getElementById(headingId + (n > 2 ? "-" + (n - 1) : ""))) n++;
            if (n > 2) headingId += "-" + (n - 1);
          }
          heading.id = headingId;
        }

        // Create the copy icon
        const copyLink = document.createElement("span");
        copyLink.className = "copy-icon";
        copyLink.textContent = "#";
        copyLink.title = "Copy link to clipboard";

        // Append the icon to the heading
        heading.appendChild(copyLink);

        // Add click event to copy link
        copyLink.addEventListener("click", (event) => {
          event.preventDefault();
          const url = `${window.location.origin}${window.location.pathname}#${heading.id}`;
          navigator.clipboard.writeText(url).then(function () {
            showTooltip(copyLink, "URL copied to clipboard!");
          }, function (err) {
            showTooltip(copyLink, "Could not copy URL");
            console.error('Async: Could not copy URL: ', err);
          });
        });
      });


        // run mobile settings
        isMobile();

        //render LaTeX (Katex)
        renderMathInElement(mdContent,
          {
            delimiters: [
              { left: "$$", right: "$$", display: true },
              { left: "\\[", right: "\\]", display: true },
              { left: "$", right: "$", display: false },
              { left: "\\(", right: "\\)", display: false }
            ]
          }
        );

        // clean internal links in mermaid elements
        var mermaids = document.getElementsByClassName("language-mermaid");

        for (var i = 0; i < mermaids.length; i++) {

          var mermaidLinks = mermaids[i].getElementsByTagName('a');

          for (f = 0; f < mermaidLinks.length;) {

            var linkElement = mermaidLinks[f]

            if (linkElement.getAttribute("href").startsWith(uriPath)) {

              var textonly = '[[' + linkElement.innerHTML + ']]';
              linkElement.replaceWith(textonly)
            }

          }

        }

        //render mermaid
        var mermaidDone = mermaid.run({
          querySelector: ".language-mermaid"
        });

        // canvas pan & zoom
        initCanvas();

        // Obsidian Leaflet maps (```leaflet blocks)
        renderLeafletMaps(popHover == false ? $("#mdContent")[0] : $("#mdHoverContent")[0]);

        //scroll to anchor

        if (anchor != "" && popHover == false) {
          var anchorId = anchor.substring(1);
          scrollToAnchor(anchorId);

          // images above the heading can finish loading later and push it down:
          // scroll again once they have loaded (for up to 3 seconds)
          var pendingImages = $('#mdContent img').filter(function () { return !this.complete; });
          if (pendingImages.length) {
            var waitUntil = Date.now() + 3000;
            var remaining = pendingImages.length;
            pendingImages.one('load error', function () {
              remaining--;
              if (remaining === 0 && Date.now() < waitUntil) {
                scrollToAnchor(anchorId, true);
              }
            });
          }
        }

        // mark search hits and jump to the clicked one (after mermaid rendered its diagrams)
        if (highlight && highlight.term) {
          Promise.resolve(mermaidDone).catch(function () { }).then(function () {
            highlightSearchResult(highlight.term, highlight.line, highlight.occurrence, highlight.mermaid);
          });
        }


      }
    });
  }
};

/**
 * Obsidian Leaflet maps: Leaflet and the map renderer are loaded the first
 * time a note with a ```leaflet block is shown (.js/leaflet/)
 */
var perliteLeafletLoading = null;

// load scripts that depend on each other: they download at the same time and
// run in the given order (async = false), instead of one request after another
function loadScriptsInOrder(srcs) {
  return Promise.all(srcs.map(function (src) {
    return new Promise(function (resolve, reject) {
      var script = document.createElement('script');
      script.src = src;
      script.async = false;
      script.onload = function () { resolve(); };
      script.onerror = function () { reject(new Error('Could not load ' + src)); };
      document.head.appendChild(script);
    });
  }));
}

function loadLeafletAssets() {
  if (window.perliteRenderLeafletMaps) {
    return Promise.resolve();
  }
  if (perliteLeafletLoading) {
    return perliteLeafletLoading;
  }
  var base = uriPath + '.js/leaflet/';
  var css = function (href) {
    return new Promise(function (resolve) {
      var link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = href;
      link.onload = link.onerror = function () { resolve(); };
      document.head.appendChild(link);
    });
  };
  // styles and scripts all download at once
  perliteLeafletLoading = Promise.all([
    css(base + 'leaflet.css'), css(base + 'perlite-leaflet.css'),
    loadScriptsInOrder([base + 'leaflet.js', base + 'js-yaml.min.js', base + 'fa-svg-core.min.js', base + 'perlite-leaflet.js'])
  ])
    .catch(function (e) {
      perliteLeafletLoading = null;
      throw e;
    });
  return perliteLeafletLoading;
}

function renderLeafletMaps(root) {
  if (!root || !root.querySelector('.perlite-leaflet')) {
    return;
  }
  loadLeafletAssets().then(function () {
    window.perliteRenderLeafletMaps(root);
  }).catch(function (e) {
    console.error(e);
  });
}

/**
 * init read-only canvas views (pan & zoom)
 * wheel / drag pans, ctrl + wheel / pinch zooms like in obsidian
 */
function initCanvas() {

  document.querySelectorAll(".perlite-canvas:not(.is-initialized)").forEach(function (canvasEl) {

    canvasEl.classList.add("is-initialized");

    const wrapper = canvasEl.querySelector(".canvas-wrapper");
    const canvas = canvasEl.querySelector(".canvas");
    const dots = canvasEl.querySelector(".perlite-canvas-dots");
    const bbox = canvasEl.dataset.bbox.split(",").map(Number);

    const minScale = 0.1;
    const maxScale = 2;
    const view = { x: 0, y: 0, scale: 1 };
    let userMoved = false;

    function clamp(value, min, max) {
      return Math.min(Math.max(value, min), max);
    }

    function apply() {
      canvas.style.transform = "translate(" + view.x + "px, " + view.y + "px) scale(" + view.scale + ")";

      // keep edges and labels readable when zoomed out
      wrapper.style.setProperty("--zoom-multiplier", Math.max(1, 1 / view.scale));
      wrapper.classList.toggle("mod-zoomed-out", view.scale < 0.3);

      if (dots) {
        const size = 20 * view.scale;
        dots.setAttribute("width", size);
        dots.setAttribute("height", size);
        dots.setAttribute("x", view.x);
        dots.setAttribute("y", view.y);
        dots.style.display = view.scale < 0.3 ? "none" : "";
      }
    }

    function fit() {
      const width = wrapper.clientWidth;
      const height = wrapper.clientHeight;
      if (!width || !height) {
        return;
      }

      const padding = 40;
      const boxWidth = Math.max(bbox[2] - bbox[0], 1);
      const boxHeight = Math.max(bbox[3] - bbox[1], 1);

      view.scale = clamp(Math.min((width - 2 * padding) / boxWidth, (height - 2 * padding) / boxHeight), minScale, 1);
      view.x = (width - boxWidth * view.scale) / 2 - bbox[0] * view.scale;
      view.y = (height - boxHeight * view.scale) / 2 - bbox[1] * view.scale;
      userMoved = false;
      apply();
    }

    // zoom around a point, relative to the wrapper
    function zoomAt(factor, cx, cy) {
      const scale = clamp(view.scale * factor, minScale, maxScale);
      view.x = cx - (cx - view.x) * (scale / view.scale);
      view.y = cy - (cy - view.y) * (scale / view.scale);
      view.scale = scale;
      userMoved = true;
      apply();
    }

    function pan(dx, dy) {
      view.x += dx;
      view.y += dy;
      userMoved = true;
      apply();
    }

    function relativePoint(clientX, clientY) {
      const rect = wrapper.getBoundingClientRect();
      return { x: clientX - rect.left, y: clientY - rect.top };
    }

    // scrollable note content inside a card, which can still scroll in this direction
    function scrollableTarget(target, deltaY) {
      const scroller = target.closest(".canvas-node-content .markdown-preview-view");
      if (!scroller || scroller.scrollHeight <= scroller.clientHeight) {
        return null;
      }
      if (deltaY < 0 && scroller.scrollTop <= 0) {
        return null;
      }
      if (deltaY > 0 && scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1) {
        return null;
      }
      return scroller;
    }

    // wheel: pan, ctrl + wheel (and trackpad pinch): zoom
    wrapper.addEventListener("wheel", function (e) {

      const lineHeight = e.deltaMode === 1 ? 16 : 1;
      const deltaX = e.deltaX * lineHeight;
      const deltaY = e.deltaY * lineHeight;

      if (!e.ctrlKey && !e.metaKey && scrollableTarget(e.target, deltaY)) {
        return;
      }

      e.preventDefault();

      if (e.ctrlKey || e.metaKey) {
        const point = relativePoint(e.clientX, e.clientY);
        zoomAt(Math.exp(-deltaY * 0.01), point.x, point.y);
      } else if (e.shiftKey && deltaX === 0) {
        pan(-deltaY, 0);
      } else {
        pan(-deltaX, -deltaY);
      }
    }, { passive: false });

    // drag to pan, two fingers to pinch zoom
    const pointers = new Map();
    let dragging = false;
    let suppressClick = false;
    let pinchDistance = 0;

    function pinchInfo() {
      const points = Array.from(pointers.values());
      return {
        distance: Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y),
        center: relativePoint((points[0].x + points[1].x) / 2, (points[0].y + points[1].y) / 2)
      };
    }

    wrapper.addEventListener("pointerdown", function (e) {

      if (e.button !== 0 || e.target.closest(".canvas-controls")) {
        return;
      }

      // no panning on media controls
      if (e.target.closest("video, audio")) {
        return;
      }

      // no panning when grabbing the scrollbar of a card
      const scroller = e.target.closest(".canvas-node-content .markdown-preview-view");
      if (scroller && e.target === scroller && e.offsetX > scroller.clientWidth) {
        return;
      }

      suppressClick = false;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY });

      if (pointers.size === 2) {
        pinchDistance = pinchInfo().distance;
      }
    });

    wrapper.addEventListener("pointermove", function (e) {

      const pointer = pointers.get(e.pointerId);
      if (!pointer) {
        return;
      }

      const dx = e.clientX - pointer.x;
      const dy = e.clientY - pointer.y;
      pointer.x = e.clientX;
      pointer.y = e.clientY;

      // start dragging after a small threshold, so links stay clickable
      if (!dragging) {
        if (Math.hypot(e.clientX - pointer.startX, e.clientY - pointer.startY) < 4) {
          return;
        }
        dragging = true;
        wrapper.classList.add("is-dragging");
        wrapper.setPointerCapture(e.pointerId);
      }

      if (pointers.size === 2) {
        const pinch = pinchInfo();
        if (pinchDistance > 0) {
          zoomAt(pinch.distance / pinchDistance, pinch.center.x, pinch.center.y);
        }
        pinchDistance = pinch.distance;
      } else if (pointers.size === 1) {
        pan(dx, dy);
      }
    });

    function endPointer(e) {
      if (!pointers.delete(e.pointerId)) {
        return;
      }
      if (pointers.size === 0) {
        suppressClick = dragging;
        dragging = false;
        wrapper.classList.remove("is-dragging");
      }
      pinchDistance = pointers.size === 2 ? pinchInfo().distance : 0;
    }

    wrapper.addEventListener("pointerup", endPointer);
    wrapper.addEventListener("pointercancel", endPointer);

    // a drag should not open the link it started on
    wrapper.addEventListener("click", function (e) {
      if (suppressClick) {
        e.preventDefault();
        e.stopPropagation();
        suppressClick = false;
      }
    }, true);

    // focus embed cards on click, the focused iframe receives the mouse (obsidian hides the blocker)
    function focusNode(node) {
      wrapper.querySelectorAll(".canvas-node.is-focused").forEach(function (focused) {
        if (focused !== node) {
          focused.classList.remove("is-focused");
        }
      });
      if (node) {
        node.classList.add("is-focused");
      }
    }

    wrapper.addEventListener("click", function (e) {
      if (!wrapper.contains(e.target)) {
        return;
      }
      const node = e.target.closest(".canvas-node");
      focusNode(node && node.querySelector(".perlite-canvas-embed") ? node : null);
    });

    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && wrapper.isConnected) {
        focusNode(null);
      }
    });

    // load a website on click (CANVAS_IFRAME_EMBEDS=click)
    canvasEl.querySelectorAll(".perlite-canvas-load").forEach(function (button) {
      button.addEventListener("click", function () {
        const content = button.closest(".canvas-node-content");
        const node = content.closest(".canvas-node");
        content.innerHTML = content.querySelector("template").innerHTML;
        content.className = "canvas-node-content perlite-canvas-embed";
        focusNode(node);
      });
    });

    // controls
    canvasEl.querySelector(".perlite-canvas-zoom-in").addEventListener("click", function () {
      zoomAt(1.25, wrapper.clientWidth / 2, wrapper.clientHeight / 2);
    });
    canvasEl.querySelector(".perlite-canvas-zoom-out").addEventListener("click", function () {
      zoomAt(0.8, wrapper.clientWidth / 2, wrapper.clientHeight / 2);
    });
    canvasEl.querySelector(".perlite-canvas-fit").addEventListener("click", fit);

    // fit again on resize (or when a hidden popover gets visible), until the user moved the view
    if (window.ResizeObserver) {
      new ResizeObserver(function () {
        if (userMoved) {
          apply();
        } else {
          fit();
        }
      }).observe(wrapper);
    }

    fit();
  });
}

/**
 * Gets the state of the graph setting inputs as a list.
 * The options in order are: \
 * [showNoLinks, showTags, sizeDepsOnConns]
 * @returns {Array}
 */
function getGraphConfig() {
  var showNoLinks = !$(".graphNoLinkOption").hasClass('is-enabled')
  var showTags = $(".graphShowTagsOption").hasClass("is-enabled")
  var sizeDepsOnConns = $(".graphSizeDepsOnConnsOption").hasClass("is-enabled")

  return [showNoLinks, showTags, sizeDepsOnConns];
}

/**
 * vis js stuff
 * @param {Boolean} modal
 * @param {String} path
 * @param {Boolean} filter_emptyNodes
 * @param {Boolean} show_tags
 * @param {Boolean} sizeDepsOnConns
 */
/**
 * remember whether the left / right sidebar is collapsed (per browser, localStorage)
 * @param {String} side "left" or "right"
 */
var sidebarDesktopWidth = 990; // same breakpoint Perlite uses for its mobile layout

function sidebarToggle(side) {
  return side === 'left' ? $('.sidebar-toggle-button.mod-left.sidebar') : $('.sidebar-toggle-button.mod-right');
}

function saveSidebarState(side) {
  if ($(window).width() < sidebarDesktopWidth) {
    return;
  }
  try {
    localStorage.setItem(side + 'SidebarCollapsed', sidebarToggle(side).first().hasClass('is-collapsed') ? 'true' : 'false');
  } catch (e) { }
}

function restoreSidebarState(side) {
  if ($(window).width() < sidebarDesktopWidth) {
    return;
  }
  var saved = null;
  try {
    saved = localStorage.getItem(side + 'SidebarCollapsed');
  } catch (e) { }
  if (saved === null) {
    return;
  }
  var toggle = sidebarToggle(side).first();
  if (toggle.length && toggle.hasClass('is-collapsed') !== (saved === 'true')) {
    toggle.trigger('click');
  }
}

/**
 * set the "Linked mentions" count in the right sidebar; the row is hidden when it is 0
 * @param {Number} count
 */
function setLinkedMentionsCount(count) {
  var flair = $('#nodeCount');
  flair.text(count);
  flair.closest('.tree-item-self').css('display', count > 0 ? '' : 'none');
}

/**
 * Quartz-style graph (default) or Perlite's original graph (Settings → Quartz graph off).
 * D3, PixiJS and .js/graph/perlite-graph.js are loaded the first time a graph is shown.
 */
var perliteGraphPath = "";
var perliteGraphLoading = null;

function useQuartzGraph() {
  return localStorage.getItem('graphStyle') !== 'perlite';
}

function loadQuartzGraph() {
  if (window.PerliteQuartzGraph) {
    return Promise.resolve(window.PerliteQuartzGraph);
  }
  if (perliteGraphLoading) {
    return perliteGraphLoading;
  }
  var base = uriPath + '.js/graph/';
  perliteGraphLoading = loadScriptsInOrder([base + 'd3.min.js', base + 'pixi.min.js', base + 'perlite-graph.js'])
    .then(function () {
      window.PerliteQuartzGraph.setCallbacks({ open: openGraphNode });
      return window.PerliteQuartzGraph;
    })
    .catch(function (e) {
      perliteGraphLoading = null;
      throw e;
    });
  return perliteGraphLoading;
}

// a node was clicked: open the note, or search for the tag (like Perlite's graph)
function openGraphNode(slug, evt) {
  if (window.PerliteQuartzGraph) {
    window.PerliteQuartzGraph.closeGlobal();
  }
  if (slug.indexOf('tags/') === 0) {
    var tag = '#' + slug.substring(5);
    $('.workspace-tab-header[data-type="search"]').click();
    $('*[type="search"]').val(tag);
    search(tag);
    return;
  }
  var url = uriPath + slugURL(encodeURIComponent('/' + slug));
  if (evt && (evt.ctrlKey || evt.metaKey)) {
    window.open(url, '_blank');
  } else {
    window.open(url, '_self');
  }
}

// pages load via AJAX, so the graph data embedded in index.php would go stale
// as the vault changes; fetch it again when the server's copy differs
var graphRefreshToken = 0;
function refreshGraphData() {
  var holder = $("#graphData");
  if (holder.length == 0) {
    return $.Deferred().resolve().promise();
  }
  return $.ajax({
    url: uriPath + "content.php?graph=" + encodeURIComponent(holder.attr("data-signature") || ""),
    dataType: "text",
    cache: false,
    success: function (result, status, xhr) {
      var signature = xhr.getResponseHeader("X-Graph-Signature");
      if (xhr.status != 200 || !signature) {
        return;
      }
      holder.html(result).attr("data-signature", signature);
      if (window.PerliteQuartzGraph) {
        window.PerliteQuartzGraph.invalidate();
      }
    }
  });
}

function graphSlug(path) {
  return String(path || '').replace(/^\//, '');
}

function renderQuartzLocalGraph() {
  $('body').addClass('perlite-quartz-graph-mode');
  var host = document.getElementById('mynetwork');
  loadQuartzGraph().then(function (graph) {
    graph.renderLocal(host, graphSlug(perliteGraphPath));
  }).catch(function (e) {
    console.error(e);
  });
}

// the sidebar graph box's global-graph button (the box is in the page before
// the graph's scripts load)
$(document).on('click', '#mynetwork .global-graph-icon', function (e) {
  e.stopPropagation();
  toggleQuartzGlobalGraph();
});

function toggleQuartzGlobalGraph() {
  loadQuartzGraph().then(function (graph) {
    graph.toggleGlobal(graphSlug(perliteGraphPath));
  }).catch(function (e) {
    console.error(e);
  });
}

function renderGraph(modal, path = "", filter_emptyNodes = false, show_tags = true, sizeDepsOnConns = false) {

  // start each page at 0 (hidden) so a page without graph data never shows the previous page's count
  if (!modal) {
    setLinkedMentionsCount(0);
  }

  // no graph found exit
  if ($("#allGraphNodes").length == 0 || $("#allGraphNodes").text == '[]') {
    console.log("Graph: no data found")
    document.getElementById("random_note").style.display = "none";
    return;
  }


  var visNodes = document.getElementById('allGraphNodes').textContent;
  var visEdges = document.getElementById('allGraphEdges').textContent;

  var jsonNodes = JSON.parse(visNodes);
  var jsonEdges = JSON.parse(visEdges);

  var currId = 0;
  path = decodeURIComponent(path);
  if (path == 'home') {
    path = '/' + homeFile;
  }


  // reset backlings count

  $('#backlinksCount').text(0);

  // get current node
  for (const x in jsonNodes) {
    if (path == ('/' + (jsonNodes[x]['title']).replace('&amp;', '&'))) {
      currId = jsonNodes[x]['id'];
      break;
    }
    else if (modal == false) {
      currId = -1;
    }
  }

  // cancel graph display if no node was found
  if (currId == -1) {
    if (!modal && window.PerliteQuartzGraph) {
      window.PerliteQuartzGraph.clearLocal(document.getElementById('mynetwork'));
    }
    return;
  }

  if (!modal) {
    perliteGraphPath = path;
  }

  // Graph Defaults

  nodeSize = parseInt($('.slider.nodeSize').val())
  varLinkDistance = parseInt($('.slider.linkDistance').val())
  varLinkThickness = parseFloat($('.slider.linkThickness').val())
  varGraphStyle = $('#graphStyleDropdown').val()


  var options = {
    interaction: {
      hover: true,
    },
    layout: {
      improvedLayout: true,
      clusterThreshold: 10000,
    },
    physics: {
      solver: 'forceAtlas2Based',
      solver: 'barnesHut',
      enabled: true,
      stabilization: {
        enabled: true,
        iterations: 1000,
        updateInterval: 10,
        onlyDynamicEdges: false,
        fit: true
      }
    },
    // configure: {
    //   enabled: true,
    //   filter: 'nodes,edges',
    //   container: container,
    //   showButton: true
    // } ,
    edges: {
      length: varLinkDistance,
      width: varLinkThickness,
      color: getComputedStyle(document.querySelector('.graph-view.color-line')).color,
      smooth: {
        type: varGraphStyle,
        enabled: true,
      }
    },

    nodes: {
      shape: 'dot',
      size: nodeSize,
      scaling: {
        min: 10,
        max: 30
      },
      font: {
        size: 16,
        color: getComputedStyle(document.querySelector('.graph-view.color-text')).color,
      },
      borderWidth: 1,
      color: {
        background: getComputedStyle(document.querySelector('.graph-view.color-fill')).color,
        border: getComputedStyle(document.querySelector('.graph-view.color-fill')).color,
        highlight: {
          border: getComputedStyle(document.querySelector('.graph-view.color-fill')).color,
          background: getComputedStyle(document.querySelector('.graph-view.color-fill')).color,
        },
        hover: {
          border: getComputedStyle(document.querySelector('.graph-view.color-fill')).color,
          background: getComputedStyle(document.querySelector('.graph-view.color-fill-highlight')).color,
        },
      },
    },

    groups: {
      tag: {
        color: {
          background: getComputedStyle(document.querySelector('.graph-view.color-fill-tag')).color,
          border: getComputedStyle(document.querySelector('.graph-view.color-fill-tag')).color,
          highlight: {
            border: getComputedStyle(document.querySelector('.graph-view.color-fill-tag')).color,
            background: getComputedStyle(document.querySelector('.graph-view.color-fill-tag')).color,
          },
        }
      }
    }
  };

  var network;

  // show the whole graph
  if (modal) {

    var container_modal = document.getElementById('graph_all');

    var nodes = new vis.DataSet(jsonNodes);
    var edges = new vis.DataSet(jsonEdges);

    edgeView = edges;
    nodeView = nodes;

    if (filter_emptyNodes) {
      nodeView = new vis.DataView(nodes, {
        filter: function (node) {
          connEdges = edgeView.get({
            filter: function (edge) {
              if (node.id == currId) {
                return true;
              }
              return (
                (edge.to == node.id) || (edge.from == node.id));
            }
          });
          return connEdges.length > 0;
        }
      });

    }

    // filter out tags
    if (!show_tags) {
      nodeView = new vis.DataView(nodes, {
        filter: function (node) {
          return !(node.group && node.group === "tag");
        }
      })
    }

    // overwrite scaling function to make all nodes the same size
    if (!sizeDepsOnConns) {
      options["nodes"]["scaling"]["customScalingFunction"] = function (min, max, total, value) {
        var maxSize = options["nodes"]["scaling"]["max"]
        var minSize = options["nodes"]["scaling"]["min"]

        var diff = maxSize - minSize;

        return Math.max(0, (nodeSize - minSize) / diff);  // reverse vis size calculation
      }
    }

    // provide the data in the vis format
    var data = {
      nodes: nodeView,
      edges: edgeView
    };

    network = new vis.Network(container_modal, data, options);

    // show loading status
    document.getElementById("loading-text").innerText = "loading graph: 0%";
    document.getElementById("loading-text").style.display = "unset";

    network.on("stabilizationProgress", function (params) {
      var widthFactor = params.iterations / params.total;
      document.getElementById("loading-text").innerText = "loading graph: " + Math.round(widthFactor * 100) + "%";
    });

    network.once("stabilizationIterationsDone", function () {
      document.getElementById("loading-text").innerText = "loading graph: 100%";
      // really clean the dom element
      setTimeout(function () {
        document.getElementById("loading-text").style.display = "none";
      }, 500);
    });




    //network.selectNodes([currId]);
    var node = network.body.nodes[currId];
    node.setOptions({
      font: {
        size: 20
      },
      color: {
        background: getComputedStyle(document.querySelector('.graph-view.color-fill-focused')).color,
      },
    });



    // local Graph
  } else {

    var myNodes = [];
    var myEdges = [];

    options['edges']['length'] = 250;

    // add current node
    for (const x in jsonNodes) {
      jsonNodes[x]['label'] = (jsonNodes[x]['label']).replace('&amp;', '&')
      jsonNodes[x]['title'] = (jsonNodes[x]['title']).replace('&amp;', '&')
      if (path == ('/' + jsonNodes[x]['title'])) {
        myNodes.push(jsonNodes[x])
        curNode = myNodes[0]
        curNode.size = '20';
        curNode.color = {
          background: getComputedStyle(document.querySelector('.graph-view.color-fill-focused')).color,
        };

        break;
      }
    }


    function idExists(id) {
      return myNodes.some(function (el) {
        return el.id === id;
      });
    }


    // search linked nodes
    for (const y in jsonEdges) {
      if (currId == jsonEdges[y]['from']) {

        // add "To" node to the nodes
        for (const x in jsonNodes) {
          if (jsonEdges[y]['to'] == jsonNodes[x]['id']) {
            if (!idExists(jsonNodes[x]['id'])) {
              myNodes.push(jsonNodes[x])
            }
            break;
          }
        }

        // add the link
        myEdges.push(jsonEdges[y]);

        // search the backlinks
      } else if (currId == jsonEdges[y]['to']) {

        // add "From" node to the nodes
        for (const x in jsonNodes) {
          if (jsonEdges[y]['from'] == jsonNodes[x]['id']) {
            if (!idExists(jsonNodes[x]['id'])) {
              myNodes.push(jsonNodes[x])
            }
            break;
          }
        }

        // add the backlink
        myEdges.push(jsonEdges[y]);
        curr = $('#backlinksCount').text();
        $('#backlinksCount').text(parseInt(curr) + 1);
      }

    }

    // build network structure

    var nodes = new vis.DataSet(myNodes);
    var edges = new vis.DataSet(myEdges);

    // filter out tags
    if (!show_tags) {
      nodeView = new vis.DataView(nodes, {
        filter: function (node) {
          return !(node.group && node.group === "tag");
        }
      })
    }

    // overwrite scaling function to make all nodes the same size
    options["nodes"]["scaling"]["customScalingFunction"] = function (min, max, total, value) {
      var maxSize = options["nodes"]["scaling"]["max"]
      var minSize = options["nodes"]["scaling"]["min"]

      var diff = maxSize - minSize;

      return Math.max(0, (nodeSize - minSize) / diff);  // reverse vis size calculation
    }

    var data = {
      nodes: nodes,
      edges: edges
    };

    // update linked mentions
    setLinkedMentionsCount(Math.max(0, nodes.length - 1));

    if (useQuartzGraph()) {
      renderQuartzLocalGraph();
      return;
    }
    $('body').removeClass('perlite-quartz-graph-mode');

    var container = document.getElementById('mynetwork');
    network = new vis.Network(container, data, options);


  }

  // jump to file function
  if (network) {

    network.on("click", function (properties) {

      if (!properties.nodes.length) return;
      var node = nodes.get(properties.nodes[0]);

      if (node.group && node.group === "tag") {
        $('.workspace-tab-header[data-type="search"]').click();
        $('*[type="search"]').val(node.title);
        search(node.title);

      } else {
        var glink = uriPath + slugURL(encodeURIComponent('/' + node.title));
        window.open(glink, "_self");
      }
    });
  }

};

/**
 * change mobile settings
 */
function isMobile() {

  if ($(window).width() < 990) {

    hideLeftMobile();

    //disable mousehover on mobile
    $('.internal-link').unbind("mouseenter");
    $('.internal-link').unbind("mouseleave");

    //override click for internal-links to use popUp instead
    if ($('.popUpSetting').hasClass('is-enabled')) {
      $('.internal-link').click(function (e) {
        e.preventDefault();
        const urlParams = new URLSearchParams(this.href.split('?')[1]);
        if (urlParams.has('link')) {
          var target = urlParams.get('link');
          target = encodeURIComponent(target);
        } else {

          const path = new URL(this.href).pathname;
          target = unslugURL(path)

        }


        if (target) {
          getContent(target, false, true, new URL(this.href).hash)
        }
        $("#popUp").css("display", "flex");
        $(".goToLink").html('<a href="' + this.href + '"> go to site</a><br><br>')
      })

    }
  }

};

/**
 * open or collapse the right side-dock
 * @param {Boolean} open
 */
function setRightSidedock(open) {

  if (open) {
    $('.workspace').addClass('is-right-sidedock-open');
    $('.mod-right-split').removeClass('is-sidedock-collapse');
    $('.mod-right').removeClass('is-collapsed');
  } else {
    $('.workspace').removeClass('is-right-sidedock-open');
    $('.mod-right-split').addClass('is-sidedock-collapse');
    $('.mod-right').addClass('is-collapsed');
  }
};

/**
 * collapse the right side-dock for canvas files and restore it for notes,
 * but only if it was collapsed by a canvas and not by the user
 * @param {Boolean} isCanvas
 */
var sidedockCollapsedByCanvas = false;

function toggleCanvasSidedock(isCanvas) {

  var isOpen = !$('.mod-right-split').hasClass('is-sidedock-collapse');

  if (isCanvas && isOpen) {
    setRightSidedock(false);
    sidedockCollapsedByCanvas = true;
  } else if (!isCanvas && sidedockCollapsedByCanvas) {
    if (!isOpen) {
      setRightSidedock(true);
    }
    sidedockCollapsedByCanvas = false;
  }
};

function hideLeftMobile() {

  $('.workspace').removeClass('is-left-sidedock-open');
  $('.mod-left-split').addClass('is-sidedock-collapse');
  $('.mod-left').addClass('is-collapsed');
  //$('.workspace-ribbon.side-dock-ribbon.mod-left').css('display', 'none');

};

/**
 * mark all occurrences of a search term in the current document
 * and scroll to the one that belongs to the clicked search result
 * @param {String} term
 * @param {String} line raw markdown line of the search hit (optional)
 * @param {Number} occurrence number of occurrences of the term before the hit (optional)
 * @param {Number} mermaid index of the mermaid diagram that contains the hit (optional)
 */
function highlightSearchResult(term, line, occurrence, mermaid) {

  const container = document.getElementById("mdContent");
  if (!container || !term) return;

  const needle = term.toLowerCase();
  const skip = "script, style, svg, textarea, .katex-mathml, .mdTitleHide, .wordCount, .charCount, .copy-icon, mark.perlite-search-highlight";

  // remove previous marks
  container.querySelectorAll("mark.perlite-search-highlight").forEach(function (m) {
    m.replaceWith(document.createTextNode(m.textContent));
  });
  container.normalize();

  // collect text nodes first, then wrap the hits
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, {
    acceptNode: function (node) {
      if (!node.nodeValue || node.nodeValue.toLowerCase().indexOf(needle) === -1) return NodeFilter.FILTER_REJECT;
      if (node.parentElement && node.parentElement.closest(skip)) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    }
  });

  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);

  const marks = [];
  nodes.forEach(function (node) {
    const text = node.nodeValue;
    const lower = text.toLowerCase();
    const frag = document.createDocumentFragment();
    let pos = 0;
    let idx;
    while ((idx = lower.indexOf(needle, pos)) !== -1) {
      if (idx > pos) frag.appendChild(document.createTextNode(text.substring(pos, idx)));
      const mark = document.createElement("mark");
      mark.className = "perlite-search-highlight";
      mark.textContent = text.substring(idx, idx + needle.length);
      frag.appendChild(mark);
      marks.push(mark);
      pos = idx + needle.length;
    }
    if (pos < text.length) frag.appendChild(document.createTextNode(text.substring(pos)));
    node.parentNode.replaceChild(frag, node);
  });

  // find the best target for the clicked line
  let target = null;

  // hit inside a mermaid diagram -> the source text is gone, jump to the diagram
  if (mermaid !== undefined && mermaid !== null && !isNaN(mermaid)) {
    const diagram = container.querySelectorAll(".language-mermaid")[mermaid];
    if (diagram) {
      target = diagram.closest("pre") || diagram;
      target.classList.add("perlite-search-highlight-block");
      target.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
  }

  if (marks.length > 0) {

    // 1. a mark whose block contains the (markdown stripped) line text
    if (line) {
      const plain = line
        .replace(/^\s*(#{1,6}\s+|[-*+]\s+(\[.\]\s+)?|\d+\.\s+|>\s*)+/, "")
        .replace(/!?\[\[([^\]|]*\|)?([^\]]*)\]\]/g, "$2")
        .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
        .replace(/[*_`~=]/g, "")
        .replace(/\s+/g, " ")
        .trim()
        .toLowerCase();

      if (plain.length > 0) {
        const blockSel = "p, li, h1, h2, h3, h4, h5, h6, td, th, pre, blockquote, dt, dd";
        const candidates = marks.filter(function (m) {
          const block = m.closest(blockSel) || m.parentElement;
          const blockText = block.textContent.replace(/\s+/g, " ").trim().toLowerCase();
          return blockText.indexOf(plain) !== -1 || (blockText.length > 0 && plain.indexOf(blockText) !== -1);
        });
        if (candidates.length > 0) {
          // prefer the candidate closest to the expected occurrence
          target = candidates.find(function (m) { return marks.indexOf(m) >= (occurrence || 0); }) || candidates[candidates.length - 1];
        }
      }
    }

    // 2. fall back to the n-th occurrence
    if (!target && occurrence !== undefined && occurrence !== null) {
      target = marks[Math.min(occurrence, marks.length - 1)];
    }

    if (!target) target = marks[0];
    target.classList.add("is-active");

  } else {
    // 3. no html text hit, maybe inside a rendered mermaid diagram
    const svgText = Array.from(container.querySelectorAll("svg")).find(function (svg) {
      return svg.textContent.toLowerCase().indexOf(needle) !== -1;
    });
    if (svgText) {
      target = svgText.closest(".language-mermaid, pre") || svgText;
      target.classList.add("perlite-search-highlight-block");
    }
  }

  if (target) {
    target.scrollIntoView({ behavior: "smooth", block: "center" });
  }
};

/**
 * search
 * @param {String} str
 */
var lastSearchTerm = "";

function search(str) {
  lastSearchTerm = str;
  if (str.length == 0) {
    $("div.search-results-children").html("");
    return;
  } else {

    str = encodeURIComponent(str);

    $.ajax({
      url: uriPath + "content.php?search=" + str, success: function (result) {

        $("div.search-results-children").html(result);
        let preCodes = $("div.search-results-children").find("pre code")
        for (var i = 0; i < preCodes.length; i++) {
          hljs.highlightElement(preCodes[i]);
        }
      }
    });
  }
};

// edit button

/**
 * @param {String} name
 * @returns {string}
 */
function getCookie(name) {
  const value = `; ${document.cookie}`;
  const parts = value.split(`; ${name}=`);
  if (parts.length === 2) return parts.pop().split(';').shift();
};

/**
 * helper
 * @param {String} oldClass
 * @param {String} newClass
 */
function replaceClass(oldClass, newClass) {
  var elem = $("." + oldClass);
  elem.removeClass(oldClass);
  elem.addClass(newClass);
};

/**
 * search entry
 * @param {Event} e
 */
function toggleSearchEntry(e) {

  el = $(e.target);
  //e.preventDefault();

  if (el.hasClass('svg-icon right-triangle')) {
    el = el.parent().parent().parent()
  } else if (el.hasClass('tree-item-icon collapse-icon')) {
    el = el.parent().parent()
  } else {
    return
  }

  if (el.hasClass('is-collapsed')) {
    el.removeClass('is-collapsed');
    el.find('.search-result-file-matches').css("display", "unset");

  } else {
    el.addClass('is-collapsed');
    el.find('.search-result-file-matches').css("display", "none");
  }

};

/**
 * nav menu collapse functions
 * @param {Event} e
 */
function toggleNavFolder(e) {
  el = $(e.target);


  if (el.hasClass('nav-folder-title-content')) {
    elIcon = el.prev()
    el = el.parent()
    el = el.next(el)
  } else if (el.hasClass('collapse-icon')) {
    elIcon = el
    el = el.parent()
    el = el.next(el)
  } else if (el.hasClass('mod-collapsible')) {
    elIcon = el.children()[0]
    elIcon = $(elIcon)
    el = el.next(el)
  } else if (el.hasClass('svg-icon right-triangle')) {
    elIcon = el.parent()
    el = el.parent().parent()
    el = el.next(el)
  } else if (el.is('path')) {
    el = el.parent().parent().parent()
    el = el.next(el)

  }

  if (elIcon.hasClass('is-collapsed')) {
    elIcon.removeClass('is-collapsed');

  } else {
    elIcon.addClass('is-collapsed');
  }

  if (el.hasClass('collapse')) {
    el.removeClass('collapse');

  } else {
    el.addClass('collapse');
  }

  return
};

/**
 *
 * @param {String} target
 * @param {Boolean} openAll
 */
function openNavMenu(target, openAll = false) {

  // open nav menu to target
  var navId = decodeURIComponent(target);
  
  // search and open tree reverse
  navId = navId.replace(/[^a-zA-Z0-9\-]/g, '_');

  navId = 'fileid-' + navId;
  var next = $('#' + navId).parent().closest('.collapse');

  do {
    next.removeClass('collapse');
    elIcon = next.prev().children()[0]
    elIcon = $(elIcon)
    elIcon.removeClass('is-collapsed');
    next = next.parent().closest('.collapse');
  }
  while (next.length != 0);

  // mark active
  $('#' + navId).addClass('perlite-link-active is-active');


};

function hideTooltip() {
  $('.tooltip').css("display", "none")
};

// show the tooltip with the given text below the given element
var tooltipTimer;
function showTooltip(el, text) {
  const tooltip = $('.tooltip');
  const rect = el.getBoundingClientRect();

  // replace the text but keep the arrow element
  tooltip.contents().filter(function () { return this.nodeType === 3; }).remove();
  tooltip.prepend(document.createTextNode(text));
  tooltip.css({ display: 'unset', height: '25px', top: rect.bottom + 8 });

  // center below the element, keep inside the viewport, point the arrow at the element
  const width = tooltip.outerWidth();
  const center = rect.left + rect.width / 2;
  const left = Math.max(8, Math.min(center - width / 2, window.innerWidth - width - 8));
  tooltip.css('left', left);
  tooltip.find('.tooltip-arrow').css({ left: center - left, right: 'initial' });

  clearTimeout(tooltipTimer);
  tooltipTimer = setTimeout(hideTooltip, 1500);
};



// on document ready stuff
$(document).ready(function () {

  // the graph's scripts download while the page's content is fetched, so the
  // graph can be drawn as soon as the content is in
  if (useQuartzGraph()) {
    loadQuartzGraph().catch(function (e) { console.error(e); });
  }


  // load settings from storage
  // ----------------------------------------

  // text size
  if (localStorage.getItem('Font_size')) {
    $('body').css('--font-text-size', localStorage.getItem('Font_size') + 'px');
  }

  $('.slider.font-size').val(parseInt($('body').css('--font-text-size')));


  // popHovers
  if (localStorage.getItem('disablePopUp') === 'true') {
    $('.disablePopUp').addClass('is-enabled')
  } else if (localStorage.getItem('disablePopUp') === 'false') {
    $('.disablePopUp').removeClass('is-enabled')
  }

  // inline title
  if (localStorage.getItem('InlineTitle') === 'hide') {
    $('.inlineTitleOption').removeClass('is-enabled')
    $('body').removeClass('show-inline-title')
  }

  // metadata
  if (localStorage.getItem('Metadata') === 'hide') {
    $('.metadataOption').addClass('is-enabled')
    $('.metadata-container').addClass('is-collapsed');
  }

  // graph style: Quartz (default) or Perlite's original graph
  if (!useQuartzGraph()) {
    $('.quartzGraphOption').removeClass('is-enabled')
  }

  // tags in the right sidebar: hidden unless enabled in the settings
  if (localStorage.getItem('showTags') === 'true') {
    $('.showTagsOption').addClass('is-enabled')
    $('body').addClass('perlite-show-tags')
  }

  // front matter properties box: hidden unless enabled in the settings
  if (localStorage.getItem('showProperties') === 'true') {
    $('.showPropertiesOption').addClass('is-enabled')
    $('body').addClass('perlite-show-properties')
  }

  // light mode
  if (localStorage.getItem('lightMode') === 'true') {
    $('body').removeClass('theme-dark')
    $('body').addClass('theme-light')
    $('.darkModeOption').removeClass('is-enabled')
  }

  // print colors
  $('#printModeDropdown').val(localStorage.getItem('printMode') || 'light')

  // popUp Setting
  if (localStorage.getItem('popUpEnabled') === 'true') {
    $('.popUpSetting').addClass('is-enabled')
  }



  // graph settings & defaults

  if (localStorage.getItem('Graph_Style')) {
    $('#graphStyleDropdown').val(localStorage.getItem('Graph_Style'))
  } else {
    $('#graphStyleDropdown').val('dynamic')
  }

  if (localStorage.getItem('Graph_NodeSize')) {
    $('.slider.nodeSize').val(localStorage.getItem('Graph_NodeSize'))
  } else {
    $('.slider.nodeSize').val(12)
  }

  if (localStorage.getItem('Graph_LinkDistance')) {
    $('.slider.linkDistance').val(localStorage.getItem('Graph_LinkDistance'))
  } else {
    $('.slider.linkDistance').val(150)
  }

  if (localStorage.getItem('Graph_LinkThickness')) {
    $('.slider.linkThickness').val(localStorage.getItem('Graph_LinkThickness'))
  } else {
    $('.slider.linkThickness').val(1)
  }

  if (localStorage.getItem('Graph_Orphans') === 'hide') {
    $('.graphNoLinkOption').removeClass('is-enabled')
  }

  if (localStorage.getItem('Graph_Tags') === 'hide') {
    $('.graphShowTagsOption').removeClass('is-enabled')
  }

  if (localStorage.getItem('Graph_NodeScaling') === 'depsOnSize') {
    $('.graphSizeDepsOnConnsOption').addClass('is-enabled')
  }

  if (localStorage.getItem('Graph_Autoreload') === 'no') {
    $('.graphAutoReloadOption').removeClass('is-enabled')
  }


  // panel sizes
  if (localStorage.getItem('leftSizePanel')) {
    $('.workspace-split.mod-horizontal.mod-left-split').css("width", localStorage.getItem('leftSizePanel'))
  } else {
    $('.workspace-split.mod-horizontal.mod-left-split').css("width", window.innerWidth / 6)
  }

  if (localStorage.getItem('rightSizePanel')) {
    $('.workspace-split.mod-horizontal.mod-right-split').css("width", localStorage.getItem('rightSizePanel'))
  } else {
    $('.workspace-split.mod-horizontal.mod-right-split').css("width", window.innerWidth / 6)
  }


  //check for graph and hide local graph if none exists
  if ($("#allGraphNodes").length == 0 || $("#allGraphNodes").text == '[]') {

    $('.clickable-icon.side-dock-ribbon-action[aria-label="Open graph view"]').css('display', 'none')
    $('.clickable-icon.view-action[aria-label="Open outline"]').css('display', 'none')
    $('.clickable-icon.view-action[aria-label="Open localGraph"]').css('display', 'none')
    $('#localGraph').css('display', 'none')
    $('#outline').css('display', 'inline')

  }


  // direct links
  const queryString = window.location.search;
  const urlParams = new URLSearchParams(queryString);

  var target = "";
  if (urlParams.has('link')) {
    var target = urlParams.get('link');

  } else {

    target = unslugURL(window.location.pathname)

  }

  if (window.location.pathname != uriPath | urlParams.has('link')) {

    target = encodeURIComponent(target)

    var hash = window.location.hash;

    getContent(target, false, false, hash);
    openNavMenu(target);

  } else {

    // load index page
    getContent("home", true);
  }
  // click on a search result file title -> open document and mark the search term
  $(document).on('click', '.search-result-file-title .tree-item-inner', function () {
    const path = $(this).closest('.search-result').attr('data-path');
    if (!path) return;
    getContent(path, false, false, "", { term: lastSearchTerm });
  });

  // click on a single search hit -> open document and jump to the hit
  $(document).on('click', '.search-result-file-match', function () {
    const path = $(this).closest('.search-result').attr('data-path');
    if (!path) return;

    $('.search-result-file-match.is-active').removeClass('is-active');
    $(this).addClass('is-active');

    getContent(path, false, false, "", {
      term: lastSearchTerm,
      line: $(this).text(),
      occurrence: parseInt($(this).attr('data-occurrence'), 10) || 0,
      mermaid: $(this).is('[data-mermaid]') ? parseInt($(this).attr('data-mermaid'), 10) : null
    });
  });

  // on search submit
  $('*[type="search"]').on('keypress', function (e) {
    if (e.which == 13) {
      search(this.value);
      return false;
    }

  });


  //mark current active menu item
  $('.perlite-link').click(function (e) {

    e.preventDefault();
    $('.perlite-link').removeClass('perlite-link-active is-active');

    $(this).addClass('perlite-link-active is-active');
  });



  // toggle left sidedock
  $('.sidebar-toggle-button.mod-left.sidebar').click(function (e) {

    e.preventDefault();


    if ($('.sidebar-toggle-button.mod-left.sidebar').hasClass('is-collapsed')) {
      $('.workspace').addClass('is-left-sidedock-open');
      $('.mod-left-split').removeClass('is-sidedock-collapse');
      $('.mod-left').removeClass('is-collapsed');

    } else {

      $('.workspace').removeClass('is-left-sidedock-open');
      $('.mod-left-split').addClass('is-sidedock-collapse');
      $('.mod-left').addClass('is-collapsed');
    }

    saveSidebarState('left');

  });


  $('.sidebar-toggle-button.mod-left.mobile-display').click(function (e) {

    if ($('.workspace-ribbon.side-dock-ribbon.mod-left').is(':hidden')) {
      $('.workspace-ribbon.side-dock-ribbon.mod-left').css('display', 'flex')
    } else {
      $('.workspace-ribbon.side-dock-ribbon.mod-left').css('display', 'none')
    }

  })



  // toggle right sidedock
  $('.sidebar-toggle-button.mod-right').click(function (e) {

    e.preventDefault();

    if ($('.sidebar-toggle-button.mod-right').hasClass('is-collapsed')) {
      $('.workspace').addClass('is-right-sidedock-open');
      $('.mod-right-split').removeClass('is-sidedock-collapse');
      $('.mod-right').removeClass('is-collapsed');

    } else {

      $('.workspace').removeClass('is-right-sidedock-open');
      $('.mod-right-split').addClass('is-sidedock-collapse');
      $('.mod-right').addClass('is-collapsed');
    }

    saveSidebarState('right');

  });

  // restore collapsed/expanded sidebars from the last visit (desktop layout only;
  // on phones the sidebars are drawers that start closed)
  restoreSidebarState('left');
  restoreSidebarState('right');
  if ($(window).width() < 990) {
    hideLeftMobile();
  }
  document.documentElement.classList.remove('perlite-restore-left-collapsed', 'perlite-restore-right-collapsed');


  // click search
  $('.workspace-tab-header[data-type="search"]').click(function (e) {
    e.preventDefault();

    $('.workspace-leaf-content[data-type="search"]').parent().css("display", "unset");
    $('.workspace-leaf-content[data-type="file-explorer"]').parent().css("display", "none");
    $('.workspace-tab-header[data-type="search"]').addClass('is-active mod-active');
    $('.workspace-tab-header[data-type="file-explorer"]').removeClass('is-active mod-active');

    // set focus to search field
    $('input[type=search]').focus();

  });

  // click file-explorer
  $('.workspace-tab-header[data-type="file-explorer"]').click(function (e) {
    e.preventDefault();
    $('.workspace-leaf-content[data-type="file-explorer"]').parent().css("display", "unset");
    $('.workspace-leaf-content[data-type="search"]').parent().css("display", "none");
    $('.workspace-tab-header[data-type="file-explorer"]').addClass('is-active mod-active');
    $('.workspace-tab-header[data-type="search"]').removeClass('is-active mod-active');
  });

  // click expand-search-all
  $('.clickable-icon.nav-action-button[aria-label="Collapse results"]').click(function (e) {
    e.preventDefault();

    if ($('.tree-item.search-result').hasClass('is-collapsed')) {
      $('.tree-item.search-result').removeClass('is-collapsed');
      $('.search-result-file-matches').css("display", "unset");
      $('.clickable-icon.nav-action-button[aria-label="Collapse results"]').removeClass('is-active');

    } else {
      $('.tree-item.search-result').addClass('is-collapsed');
      $('.search-result-file-matches').css("display", "none");
      $('.clickable-icon.nav-action-button[aria-label="Collapse results"]').addClass('is-active');
    }
  });


  // click expand-file-explorer-all
  $('.clickable-icon.nav-action-button[aria-label="Expand all"]').click(function (e) {
    e.preventDefault();
    const target = $(this);
    const panel = this.closest('.nav-files-container');
    const firstRevealedRow = panel.querySelector(
      '.nav-folder-children.collapse > .tree-item > .nav-folder-title, ' +
      '.nav-folder-children.collapse > .tree-item > .nav-file-title'
    );

    $('.nav-folder-children.collapse').removeClass('collapse')
    $('.nav-folder').removeClass('is-collapsed');
    $('.collapse-icon').removeClass('is-collapsed');
    $('.clickable-icon.nav-action-button[aria-label="Collapse all"]').css('display', 'unset');
    target.css('display', 'none');

    if (firstRevealedRow) {
      const panelBottom = panel.getBoundingClientRect().top + panel.clientHeight;
      const overflow = firstRevealedRow.getBoundingClientRect().bottom - panelBottom;
      if (overflow > 0) {
        panel.scrollTop += Math.ceil(overflow);
      }
    }

  });


  // click collapse file-explorer-all
  $('.clickable-icon.nav-action-button[aria-label="Collapse all"]').click(function (e) {
    e.preventDefault();
    const target = $(this);

    parents = $('.nav-folder-children').parent()

    parents.each(function (index, value) {
      parent = $(this)
      if (!$(this).hasClass('mod-root')) {
        parent.find('.nav-folder-children').addClass('collapse');
        parent.find('.collapse-icon').addClass('is-collapsed');
      }
    })

    $('.nav-folder').addClass('is-collapsed');
    $('.clickable-icon.nav-action-button[aria-label="Expand all"]').css('display', 'unset');
    target.css('display', 'none');

  });


  // copy URL function
  $('.clickable-icon.view-action[aria-label="Copy URL"]').click(function (e) {
    e.preventDefault();
    var button = e.currentTarget;
    var text = window.location.href;

    navigator.clipboard.writeText(text).then(function () {
      showTooltip(button, "URL copied to clipboard!");
    }, function (err) {
      showTooltip(button, "Could not copy URL");
      console.error('Async: Could not copy URL: ', err);
    });
  });



  // rezise Handler right
  const rightDockContainer = $('.workspace-split.mod-horizontal.mod-right-split')
  $('.workspace-leaf-resize-handle.right-dock').mousedown(function (e) {

    e.preventDefault()

    $(document).mouseup(function (e) {
      $(document).unbind('mousemove')
      localStorage.setItem('rightSizePanel', rightDockContainer.css("width"))
    });

    $(document).mousemove(function (e) {
      e.preventDefault()
      rightDockContainer.css("width", $(document).width() - e.pageX)

    });

  });


  // rezise Handler left
  const leftDockContainer = $('.workspace-split.mod-horizontal.mod-left-split')
  $('.workspace-leaf-resize-handle.left-dock').mousedown(function (e) {

    e.preventDefault()


    $(document).mouseup(function (e) {
      $(document).unbind('mousemove')
      localStorage.setItem('leftSizePanel', leftDockContainer.css("width"))
    });

    $(document).mousemove(function (e) {
      e.preventDefault()
      leftDockContainer.css("width", e.pageX)

    });

  });



  //  Global Settings and Event Handler
  // --------------------------------

  // load themes
  var dropDownValues = '<option value="Default">Obsidian Default</option>';
  var perliteDefault = ""
  $('.theme').each(function (i) {
    themeName = $(this).data('themename');
    themeId = $('.theme')[i].id;
    dropDownValues += '<option value="' + themeId + '">' + themeName + '</option>'

    // get current active
    if (!$('.theme')[i].disabled) {
      perliteDefault = $('.theme')[i].id;
    }

  })


  // fill dropdown
  $('#themeDropdown').html(dropDownValues);

  // change theme
  $("#themeDropdown").change(function (e) {
    target = $(e.target)

    // switch on the selected theme and off the others; a theme that's already
    // in the right state is left alone (switching the active theme off and on
    // again dropped its styles for a moment on every page load)
    selectedTheme = target.val()
    $('.theme').each(function () {
      var on = selectedTheme !== 'Default' && this.id === selectedTheme;
      if (this.disabled === on) {
        this.disabled = !on;
      }
    });

    localStorage.setItem('Theme', target.val());

  });

  // change print colors
  $("#printModeDropdown").change(function (e) {
    localStorage.setItem('printMode', $(e.target).val());
  });

  // apply print colors, the light variant of the active theme is used for "light" and "bw"
  var printSwappedTheme = false;

  window.addEventListener('beforeprint', function () {
    var printMode = localStorage.getItem('printMode') || 'light';
    $('body').addClass('perlite-print-' + printMode);

    if (printMode !== 'screen' && $('body').hasClass('theme-dark')) {
      $('body').removeClass('theme-dark').addClass('theme-light');
      printSwappedTheme = true;
    }
  });

  window.addEventListener('afterprint', function () {
    $('body').removeClass('perlite-print-light perlite-print-screen perlite-print-bw');

    if (printSwappedTheme) {
      $('body').removeClass('theme-light').addClass('theme-dark');
      printSwappedTheme = false;
    }
  });

  //set active theme
  if (localStorage.getItem('Theme')) {
    $('#themeDropdown').val(localStorage.getItem('Theme'));
    $("#themeDropdown").trigger('change');

  } else {
    $('#themeDropdown').val(perliteDefault);
  }


  // reset Theme
  $('#resetTheme').click(function () {
    $('#themeDropdown').val(perliteDefault);
    $('#themeDropdown').change();
    localStorage.removeItem('Theme');
  })

  // text size input slider
  $('.slider.font-size').click(function (e) {
    e.preventDefault();
    target = $(e.target)

    $('body').css('--font-text-size', target.val() + 'px')
    localStorage.setItem('Font_size', target.val());

    $('.slider.font-size').val(parseInt($('body').css('--font-text-size')));

  });

  // Textsize Restore Defaults Button
  $('.clickable-icon[aria-label="Restore text settings"]').click(function (e) {
    e.preventDefault();

    $('body').css('--font-text-size', '15px')
    localStorage.removeItem('Font_size')
    $('.slider.font-size').val(parseInt($('body').css('--font-text-size')));

  });

  // Panelsize Restore Defaults Button
  $('.clickable-icon[aria-label="Restore panel settings"]').click(function (e) {
    e.preventDefault();

    localStorage.removeItem('rightSizePanel')
    localStorage.removeItem('leftSizePanel')

    $('.workspace-split.mod-horizontal.mod-left-split').css("width", "450px")
    $('.workspace-split.mod-horizontal.mod-right-split').css("width", "450px")
  });



  // inLine Title Option
  $('.inlineTitleOption').click(function (e) {
    e.preventDefault();
    target = $('.inlineTitleOption')

    if (target.hasClass('is-enabled')) {
      target.removeClass('is-enabled')
      $('body').removeClass('show-inline-title')
      localStorage.setItem('InlineTitle', 'hide');

    } else {
      target.addClass('is-enabled')
      $('body').addClass('show-inline-title')
      localStorage.removeItem('InlineTitle');

    }
  });


  // Disable PopHover Option
  $('.disablePopUp').click(function (e) {
    e.preventDefault();
    target = $('.disablePopUp')

    if (target.hasClass('is-enabled')) {
      target.removeClass('is-enabled')
      localStorage.setItem('disablePopUp', 'false');

    } else {
      target.addClass('is-enabled')
      localStorage.setItem('disablePopUp', 'true');

    }
  });

  // Darkmode / Lightmode change
  $('.darkModeOption').click(function (e) {
    e.preventDefault();
    target = $('.darkModeOption')

    if (target.hasClass('is-enabled')) {
      target.removeClass('is-enabled')

      $('body').removeClass('theme-dark')
      $('body').addClass('theme-light')
      localStorage.setItem('lightMode', 'true');

    } else {
      target.addClass('is-enabled')
      $('body').removeClass('theme-light')
      $('body').addClass('theme-dark')
      localStorage.removeItem('lightMode');

    }
  });

  // PopUp change (mobile only)
  $('.popUpSetting').click(function (e) {
    e.preventDefault();
    target = $('.popUpSetting')

    if (target.hasClass('is-enabled')) {
      target.removeClass('is-enabled')
      localStorage.removeItem('popUpEnabled');

    } else {
      target.addClass('is-enabled')
      localStorage.setItem('popUpEnabled', 'true');

    }
  });


  // collapse Metadata Option
  $('.showTagsOption').click(function (e) {
    e.preventDefault();
    var show = !$('.showTagsOption').hasClass('is-enabled');
    $('.showTagsOption').toggleClass('is-enabled', show);
    $('body').toggleClass('perlite-show-tags', show);
    localStorage.setItem('showTags', show ? 'true' : 'false');
    // the Quartz graph shows tag nodes only with this setting
    if (useQuartzGraph() && window.PerliteQuartzGraph && perliteGraphPath) {
      window.PerliteQuartzGraph.rerender(document.getElementById('mynetwork'));
    }
  });

  $('.quartzGraphOption').click(function (e) {
    e.preventDefault();
    var quartz = !$('.quartzGraphOption').hasClass('is-enabled');
    $('.quartzGraphOption').toggleClass('is-enabled', quartz);
    localStorage.setItem('graphStyle', quartz ? 'quartz' : 'perlite');
    // redraw the local graph in the chosen style
    if (window.PerliteQuartzGraph) {
      window.PerliteQuartzGraph.closeGlobal();
      window.PerliteQuartzGraph.clearLocal(document.getElementById('mynetwork'));
    } else {
      $('#mynetwork').empty();
    }
    $('body').toggleClass('perlite-quartz-graph-mode', quartz);
    if (perliteGraphPath) {
      renderGraph(false, encodeURIComponent(perliteGraphPath));
    }
  });

  $('.showPropertiesOption').click(function (e) {
    e.preventDefault();
    var show = !$('.showPropertiesOption').hasClass('is-enabled');
    $('.showPropertiesOption').toggleClass('is-enabled', show);
    $('body').toggleClass('perlite-show-properties', show);
    localStorage.setItem('showProperties', show ? 'true' : 'false');
  });

  $('.metadataOption').click(function (e) {
    e.preventDefault();
    target = $('.metadataOption')

    if (target.hasClass('is-enabled')) {
      target.removeClass('is-enabled')
      if ($('.metadata-container').hasClass('is-collapsed')) {
        $('.metadata-container').removeClass('is-collapsed');
      }
      localStorage.removeItem('Metadata');

    } else {
      target.addClass('is-enabled')

      if (!$('.metadata-container').hasClass('is-collapsed')) {
        $('.metadata-container').addClass('is-collapsed');
        localStorage.setItem('Metadata', 'hide');
      }
    }
  });


  //  Graph Settings and Event Handler
  // --------------------------------
  // open Graph
  $('.clickable-icon.side-dock-ribbon-action[aria-label="Open graph view"]').click(function (e) {
    e.preventDefault();

    // Quartz graph: the global graph opens over the page
    if (useQuartzGraph()) {
      toggleQuartzGlobalGraph();
      return;
    }

    str = document.getElementsByClassName('perlite-link-active');
    isMobile();

    if (str[0] != undefined) {
      str = str[0].getAttribute('onclick');
      str = str.substring(0, str.length - 3);
      str = str.substring(12, str.length);

    } else {
      str = "";
    }

    [showNoLinks, showTags, sizeDepsOnConns] = getGraphConfig()
    renderGraph(true, str, showNoLinks, showTags, sizeDepsOnConns);

    if ($('.view-header-nav-buttons[data-section="close"]').is(':hidden')) {
      // show graph and close button
      $('.view-header-nav-buttons[data-section="close"]').css('display', 'flex');
      $('#graph_content').css('display', 'unset');
      $('.markdown-reading-view').css('display', 'none');

      // hide right side-dock
      $('.workspace').removeClass('is-right-sidedock-open');
      $('.mod-right-split').addClass('is-sidedock-collapse');
      $('.mod-right').addClass('is-collapsed');

    } else {

      $('.view-header-nav-buttons[data-section="close"]').click();

    }


  });

  // close Graph
  $('.view-header-nav-buttons[data-section="close"]').click(function (e) {
    e.preventDefault();

    // hide graph and close button
    $('.view-header-nav-buttons[data-section="close"]').css('display', 'none');
    $('#graph_content').css('display', 'none');
    $('.markdown-reading-view').css('display', 'flex');

    // show right side-dock
    $('.workspace').addClass('is-right-sidedock-open');
    $('.mod-right-split').removeClass('is-sidedock-collapse');
    $('.mod-right').removeClass('is-collapsed');
  });
  // open Graph settings
  $('.clickable-icon.graph-controls-button.mod-open[aria-label="Open graph settings"]').click(function (e) {
    e.preventDefault();

    target = $(e.target)
    $('.graph-controls').removeClass('is-close')
  });

  // close Graph settings
  $('.clickable-icon.graph-controls-button.mod-close[aria-label="Close"]').click(function (e) {
    e.preventDefault();
    $('.graph-controls').addClass('is-close')
  });

  // Graph Show Links Option (Orphans)
  $('.graphNoLinkOption').click(function (e) {
    e.preventDefault();
    target = $('.graphNoLinkOption')

    if (target.hasClass('is-enabled')) {
      target.removeClass('is-enabled')

      if ($('.graphAutoReloadOption').hasClass('is-enabled')) {
        [showNoLinks, showTags, sizeDepsOnConns] = getGraphConfig()
        renderGraph(true, str, true, showTags, sizeDepsOnConns);
      }

      localStorage.setItem('Graph_Orphans', 'hide');


    } else {
      target.addClass('is-enabled')
      if ($('.graphAutoReloadOption').hasClass('is-enabled')) {
        [showNoLinks, showTags, sizeDepsOnConns] = getGraphConfig()
        renderGraph(true, str, false, showTags, sizeDepsOnConns);
      }
      localStorage.removeItem('Graph_Orphans');
    }
  });

  // Graph Show Tags Option
  $('.graphShowTagsOption').click(function (e) {
    e.preventDefault();
    target = $('.graphShowTagsOption')

    if (target.hasClass('is-enabled')) {
      target.removeClass('is-enabled')

      if ($('.graphAutoReloadOption').hasClass('is-enabled')) {
        [showNoLinks, showTags, sizeDepsOnConns] = getGraphConfig()
        renderGraph(true, str, showNoLinks, false, sizeDepsOnConns);
      }

      localStorage.setItem('Graph_Tags', 'hide');

    } else {
      target.addClass('is-enabled')
      if ($('.graphAutoReloadOption').hasClass('is-enabled')) {
        [showNoLinks, showTags, sizeDepsOnConns] = getGraphConfig()
        renderGraph(true, str, showNoLinks, true, sizeDepsOnConns);
      }
      localStorage.removeItem('Graph_Tags');
    }
  });

  // Graph Node Size Depends On Node Connection Number Option
  $('.graphSizeDepsOnConnsOption').click(function (e) {
    e.preventDefault();
    target = $('.graphSizeDepsOnConnsOption')

    if (target.hasClass('is-enabled')) {
      target.removeClass('is-enabled')

      if ($('.graphAutoReloadOption').hasClass('is-enabled')) {
        [showNoLinks, showTags, sizeDepsOnConns] = getGraphConfig()
        renderGraph(true, str, showNoLinks, showTags, false);
      }

      localStorage.setItem('Graph_NodeScaling', 'default');

    } else {
      target.addClass('is-enabled')
      if ($('.graphAutoReloadOption').hasClass('is-enabled')) {
        [showNoLinks, showTags, sizeDepsOnConns] = getGraphConfig()
        renderGraph(true, str, showNoLinks, showTags, true);
      }
      localStorage.setItem('Graph_NodeScaling', 'depsOnSize');
    }
  });

  // Graph Auto-reload Option
  $('.graphAutoReloadOption').click(function (e) {
    e.preventDefault();
    target = $('.graphAutoReloadOption')

    if (target.hasClass('is-enabled')) {
      target.removeClass('is-enabled')
      localStorage.setItem('Graph_Autoreload', 'no');

    } else {
      target.addClass('is-enabled')
      localStorage.removeItem('Graph_Autoreload');
    }
  });

  // Graph Node Size Option
  $('.nodeSize').click(function (e) {
    e.preventDefault();
    target = $(e.target)

    $('#nodeSizeVal').text(target.val())

    if ($('.graphAutoReloadOption').hasClass('is-enabled')) {
      [showNoLinks, showTags, sizeDepsOnConns] = getGraphConfig()
      renderGraph(true, str, showNoLinks, showTags, sizeDepsOnConns);
    }

    localStorage.setItem('Graph_NodeSize', target.val());

  });
  // Graph Link Distance Option
  $('.linkDistance').click(function (e) {
    e.preventDefault();
    target = $(e.target)

    $('#linkDistanceVal').text(target.val())
    var showNoLinks = !$(".graphNoLinkOption").hasClass('is-enabled')
    if ($('.graphAutoReloadOption').hasClass('is-enabled')) {
      [showNoLinks, showTags, sizeDepsOnConns] = getGraphConfig()
      renderGraph(true, str, showNoLinks, showTags, sizeDepsOnConns);
    }
    localStorage.setItem('Graph_LinkDistance', target.val());

  });
  // Graph Link Thickness Option
  $('.linkThickness').click(function (e) {
    e.preventDefault();
    target = $(e.target)

    $('#linkThicknessVal').text(target.val())
    var showNoLinks = !$(".graphNoLinkOption").hasClass('is-enabled')
    if ($('.graphAutoReloadOption').hasClass('is-enabled')) {
      [showNoLinks, showTags, sizeDepsOnConns] = getGraphConfig()
      renderGraph(true, str, showNoLinks, showTags, sizeDepsOnConns);
    }
    localStorage.setItem('Graph_LinkThickness', target.val());

  });

  // Graph Style Change
  $("#graphStyleDropdown").change(function (e) {
    e.preventDefault();
    target = $(e.target)
    if ($('.graphAutoReloadOption').hasClass('is-enabled')) {
      [showNoLinks, showTags, sizeDepsOnConns] = getGraphConfig()
      renderGraph(true, str, showNoLinks, showTags, sizeDepsOnConns);
    }
    localStorage.setItem('Graph_Style', target.val());
  });

  // Graph Reload Button
  $("#graphReload").click(function (e) {
    [showNoLinks, showTags, sizeDepsOnConns] = getGraphConfig()
    renderGraph(true, str, showNoLinks, showTags, sizeDepsOnConns);

  });

  // Graph Restore Defaults Button
  $('.clickable-icon.graph-controls-button.mod-reset[aria-label="Restore default settings"]').click(function (e) {
    e.preventDefault();

    if (!$('.graphNoLinkOption').hasClass('is-enabled')) {
      $('.graphNoLinkOption').addClass('is-enabled')
    }

    if (!$(".graphShowTagsOption").hasClass("is-enabled")) {
      $(".graphShowTagsOption").addClass("is-enabled")
    }

    if ($(".graphSizeDepsOnConnsOption").hasClass("is-enabled")) {
      $(".graphSizeDepsOnConnsOption").removeClass("is-enabled")
    }

    if (!$('.graphAutoReloadOption').hasClass('is-enabled')) {
      $('.graphAutoReloadOption').addClass('is-enabled')
    }

    $('.slider.linkThickness').val(1)
    $('.slider.linkDistance').val(150)
    $('.slider.nodeSize').val(12)
    $('#graphStyleDropdown').val('dynamic')

    localStorage.removeItem('Graph_Orphans');
    localStorage.removeItem('Graph_ShowTags');
    localStorage.removeItem('Graph_NodeScaling')
    localStorage.removeItem('Graph_Autoreload');
    localStorage.removeItem('Graph_Style');
    localStorage.removeItem('Graph_LinkDistance');
    localStorage.removeItem('Graph_LinkThickness');
    localStorage.removeItem('Graph_NodeSize');


    [showNoLinks, showTags, sizeDepsOnConns] = getGraphConfig()
    renderGraph(true, str, showNoLinks, showTags, sizeDepsOnConns);

  });





  //  Modal Event Handler
  // --------------------------------

  // info modal
  $('.clickable-icon.side-dock-ribbon-action[aria-label="Help"]').click(function (e) {
    $.ajax({
      url: uriPath + "content.php?about", success: function (result) {

        $("div.aboutContent").html(result);
        $("#about").css("display", "flex");
        //$(".modal-title").html('Perlite');
        // hljs.highlightAll();

      }
    });

  });

  // links to a heading / footnote on the same page ([[#Heading]], [^1]) and
  // outline (table of contents) links, in the sidebar or the mobile pop-up
  $(document).on('click', '#mdContent a[href^="#"]:not(.tag), #toc a[href^="#"], #popUpContent .toc-item a[href^="#"]', function (e) {
    var hash = this.getAttribute('href');
    var inPopup = $(this).closest('#popUpContent').length > 0;
    if (hash.length > 1 && scrollToAnchor(hash.substring(1))) {
      e.preventDefault();
      history.replaceState(history.state, '', location.pathname + location.search + hash);
      if (inPopup) {
        $('#popUp').css('display', 'none');
      }
    }
  });

  // footnote preview on hover (always on, independent of the page-preview setting)
  var footnoteHideTimer = null;
  var footnotePopover = null;

  function hideFootnotePopover() {
    clearTimeout(footnoteHideTimer);
    if (footnotePopover) {
      footnotePopover.remove();
      footnotePopover = null;
    }
  }

  function findFootnoteItem(link) {
    var id = (link.getAttribute('href') || '').replace(/^#/, '');
    if (!id) {
      return null;
    }
    // the footnote list belonging to this note (embedded notes have their own)
    for (var el = link.parentElement; el; el = el.parentElement) {
      var section = el.querySelector(':scope > section.footnotes');
      if (section) {
        return section.querySelector('li[id="' + CSS.escape(id) + '"]');
      }
    }
    return null;
  }

  function showFootnotePopover(link) {
    var item = findFootnoteItem(link);
    if (!item) {
      return;
    }
    hideFootnotePopover();

    var content = item.cloneNode(true);
    content.querySelectorAll('.footnote-backref').forEach(function (b) { b.remove(); });
    content.removeAttribute('id');

    footnotePopover = $('<div class="popover perlite-footnote-popover">'
      + '<div class="markdown-embed" data-type="footnote"><div class="markdown-embed-content">'
      + '<div class="markdown-preview-view markdown-rendered"></div></div></div></div>');
    footnotePopover.find('.markdown-preview-view').append($(content).contents());
    footnotePopover.appendTo(document.body);

    // below the link, or above it when there is no room; kept inside the window
    var r = link.getBoundingClientRect();
    var pop = footnotePopover[0].getBoundingClientRect();
    var margin = 8;
    var top = r.bottom + 6;
    if (top + pop.height > window.innerHeight - margin && r.top - 6 - pop.height > margin) {
      top = r.top - 6 - pop.height;
    }
    var left = Math.min(Math.max(margin, r.left - 12), window.innerWidth - pop.width - margin);
    footnotePopover.css({ top: Math.max(margin, top) + 'px', left: Math.max(margin, left) + 'px' });
  }

  $(document).on('mouseenter', 'sup.footnote-ref a', function () {
    clearTimeout(footnoteHideTimer);
    showFootnotePopover(this);
  });
  $(document).on('mouseenter', '.perlite-footnote-popover', function () {
    clearTimeout(footnoteHideTimer);
  });
  $(document).on('mouseleave', 'sup.footnote-ref a, .perlite-footnote-popover', function () {
    clearTimeout(footnoteHideTimer);
    footnoteHideTimer = setTimeout(hideFootnotePopover, 300);
  });
  // close it when the page scrolls or a footnote link is clicked
  document.addEventListener('scroll', function (e) {
    if (footnotePopover && !footnotePopover[0].contains(e.target)) {
      hideFootnotePopover();
    }
  }, true);
  $(document).on('click', 'sup.footnote-ref a', hideFootnotePopover);

  // keep an open image preview fitted to the screen when the window changes size
  $(window).on('resize', function () {
    if (window.fitImagePreview) {
      window.fitImagePreview();
    }
  });

  // setting modal
  $('.clickable-icon.side-dock-ribbon-action[aria-label="Settings"]').click(function (e) {

    $("#settings").css("display", "flex");

  });

  // open random note
  $('.clickable-icon.side-dock-ribbon-action[aria-label="Open random note"]').click(function (e) {

    var nodes = JSON.parse($("#allGraphNodes").text())
    nodesCount = nodes.length

    min = Math.ceil(0);
    max = Math.floor(nodesCount);

    // don't load tags as random nodes
    do {
      tag = true
      randomNode = Math.floor(Math.random() * (max - min) + min)
      if (nodes[randomNode]['title'].substring(0, 1) != "#") {
        tag = false
      }

    } while (tag);

    target = '/' + nodes[randomNode]['title']
    target = encodeURIComponent(target);
    getContent(target)

  });

  // open random note
  $('.clickable-icon.side-dock-ribbon-action[aria-label="Open TOC"]').click(function (e) {

    console.log("open TOC")

    $("#popUpContent").html($("#toc").html())
    $(".popup-modal-title").text($(".popup-modal-title").text() + ' - Content');
    $("#popUp").css("display", "flex")

  });

  /**
   * close modal
   * @param {String[]} elementIds
   */
  function hideElements(elementIds) {
    elementIds.forEach(function (id) {
      $("#" + id).css("display", "none");
    });
  }

  $('.modal-close-button').click(function (e) {
    hideElements(["settings", "about", "popUp", "img-modal"]);
  });

  $(document).keydown(function (e) {
    if (e.key === "Escape") {
      hideElements(["settings", "about", "popUp", "img-modal"]);
    }
  });

  // local Graph & Tag & Toc (outline) Switch
  $('.clickable-icon.view-action[aria-label="Open outline"]').click(function (e) {


    if ($('#outline').css('display') == 'inline') {
      localStorage.setItem("showTOC", "false")
      $('#outline').css('display', 'none')


    } else {
      localStorage.setItem("showTOC", "true")
      $('#outline').css('display', 'inline')
    }

  });

  $('.clickable-icon.view-action[aria-label="Open localGraph"]').click(function (e) {

    if ($('#localGraph').css('display') == 'inline') {
      localStorage.setItem("showLocalGraph", "false")
      $('#localGraph').css('display', 'none')
    } else {
      localStorage.setItem("showLocalGraph", "true")
      $('#localGraph').css('display', 'inline')
      if (useQuartzGraph() && perliteGraphPath) {
        renderQuartzLocalGraph();
      }
    }
  });

  // Quartz graph: Ctrl/Cmd + G opens / closes the global graph
  $(document).on('keydown', function (e) {
    if ((e.key === 'g' || e.key === 'G') && (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && useQuartzGraph()) {
      if ($("#allGraphNodes").length == 0) {
        return;
      }
      e.preventDefault();
      toggleQuartzGlobalGraph();
    }
  });

  // (the Quartz graph redraws itself when the theme or light / dark mode
  // changes, see perlite-graph.js)

  $('.clickable-icon.view-action[aria-label="Open Tags"]').click(function (e) {

    if ($('#tags_container').css('display') == 'block') {
      localStorage.setItem("showLocalTags", "false")
      $('#tags_container').css('display', 'none')
    } else {
      localStorage.setItem("showLocalTags", "true")
      $('#tags_container').css('display', 'block')
    }
  });


  // init mermaid
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    // mermaid 13: 'dark' is the new dark theme, 'classic-dark' the previous look
    theme: 'classic-dark'
  });


  // handle browser history 
  window.addEventListener("popstate", function (event) {

    target = unslugURL(window.location.pathname)
    getContent(target)

  });

});