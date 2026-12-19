/* Blocking <head> script: applies the saved theme before first paint.
 * Cookie name matches THEME_COOKIE in src/theme/crystallineMuiTheme.ts. */
(function () {
  var match = document.cookie.match(/(?:^|;\s*)rulebridge_theme=(\w+)/);
  var theme = match
    ? match[1]
    : window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light';
  document.documentElement.setAttribute('data-theme', theme === 'dark' ? 'dark' : 'light');
})();
