/* Local stand-in for a video-analytics vendor script (not a real vendor's code): finds the page's media elements and pings home once. */
(function () {
  var n = document.querySelectorAll('video,iframe[src*="player"]').length;
  var img = new Image(); img.src = 'https://analytics.video-demo.example/collect?e=init&n=' + n;
})();
