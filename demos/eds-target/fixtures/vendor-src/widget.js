/* Local stand-in for a chat-widget vendor script (not a real vendor's code): reads the visitor id, draws a launcher button and pings home. */
(function () {
  var sid = (document.cookie.match(/(?:^|; )_chat_sid=([^;]*)/) || [])[1] || Math.random().toString(36).slice(2);
  var b = document.createElement('button');
  b.setAttribute('aria-label', 'Chat');
  b.style.cssText = 'position:fixed;right:16px;bottom:16px;width:56px;height:56px;border-radius:28px;border:0;background:#1473e6;color:#fff;z-index:2147483000';
  b.textContent = '?';
  document.body.appendChild(b);
  b.addEventListener('click', function (e) { e.stopPropagation(); });
  var img = new Image(); img.src = 'https://widget.chat-demo.example/ping?e=load&sid=' + sid;
})();
