(function () {
  'use strict';
  if (window.__crmSourceTracking) return;
  var current = document.currentScript;
  var crmOrigin;
  try {
    var scriptUrl = current && (current.src || (current.getAttribute && current.getAttribute('data-rocket-src')));
    var parsed = new URL(scriptUrl);
    if (!/^https?:$/.test(parsed.protocol)) return;
    crmOrigin = parsed.origin;
  } catch (_) { return; }
  window.__crmSourceTracking = true;
  function pageUrl() { return window.location.href.split('#')[0]; }
  function capture(form) {
    if (!form || !form.matches('.w-form form')) return;
    var field = form.querySelector('input[name="crm_page_url"]');
    if (!field) {
      field = document.createElement('input');
      field.type = 'hidden';
      field.name = 'crm_page_url';
      field.setAttribute('data-name', 'crm_page_url');
      form.appendChild(field);
    }
    field.value = pageUrl();
  }
  function send(frame) {
    try {
      var src = new URL((frame.getAttribute && frame.getAttribute('data-lazy-src')) || frame.src, window.location.href);
      if (src.origin === crmOrigin && /^\/book\//.test(src.pathname) && frame.contentWindow)
        frame.contentWindow.postMessage({type:'crm:source-page',url:pageUrl()}, crmOrigin);
    } catch (_) {}
  }
  function init() {
    document.querySelectorAll('.w-form form').forEach(capture);
    document.querySelectorAll('iframe').forEach(function(frame) { send(frame); frame.addEventListener('load',function(){send(frame);}); });
  }
  document.addEventListener('submit',function(event){capture(event.target);},true);
  window.addEventListener('message',function(event){
    if(event.origin !== crmOrigin || !event.data || event.data.type !== 'crm:request-source-page')return;
    document.querySelectorAll('iframe').forEach(function(frame){if(event.source === frame.contentWindow)send(frame);});
  });
  if(document.readyState === 'loading')document.addEventListener('DOMContentLoaded',init);
  else init();
})();
