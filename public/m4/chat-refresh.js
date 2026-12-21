(function () {
  var busy = false;
  var pendingChat = "";
  function connectionNotice(message) {
    var notice = document.getElementById("chat-connection-status");
    if (!message) { if (notice) notice.remove(); return; }
    var log = document.getElementById("chat-log");
    if (!log) return;
    if (!notice) {
      notice = document.createElement("div");
      notice.id = "chat-connection-status";
      notice.setAttribute("role", "status");
      notice.style.cssText = "padding:10px 12px;background:#fff7ed;color:#9a3412;font-size:13px;line-height:1.5";
      log.parentElement.insertBefore(notice, log);
    }
    notice.textContent = message;
  }
  function refreshConversation() {
    if (busy || document.hidden || !window.state || !state.me || state.sending || state.saving) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      connectionNotice("Mất kết nối mạng. Tin mới sẽ được tải khi có mạng trở lại.");
      return;
    }
    var selected = state.selected;
    var stamp = window.__hubBootStamp;
    var snapshot = JSON.stringify([state.tasks, state.chats]);
    var project = projectOf(state.tasks.find(function (task) { return task.id === selected; }) || {});
    if (selected && (!project || !project.id)) return;
    busy = true;
    google.script.run.withSuccessHandler(function (data) {
      busy = false;
      if (stamp === window.__hubBootStamp && data && data.me) connectionNotice("");
      if (stamp !== window.__hubBootStamp || selected !== state.selected || !data || !data.me || state.sending || state.saving) return;
      // A send or edit may have finished while this older request was in flight.
      if (snapshot !== JSON.stringify([state.tasks, state.chats])) return;
      if (Array.isArray(data.tasks) && JSON.stringify(state.tasks) !== JSON.stringify(data.tasks)) {
        state.tasks = data.tasks;
        if (selected && !state.tasks.some(function (task) { return task.id === selected; })) {
          state.selected = "";
          state.phonePane = "list";
          pendingChat = "";
          if (state.view === "work") renderWork();
          return;
        }
        if (state.view === "work") renderTree();
      }
      var incoming = data.chats || {};
      var conversationId = project && project.id;
      var previous = JSON.stringify((state.chats || {})[conversationId] || []);
      var next = JSON.stringify(incoming[conversationId] || []);
      if (previous !== next && selected) pendingChat = selected;
      state.chats = incoming;
      if (!selected || pendingChat !== selected) return;
      var input = document.getElementById("chat-input");
      var log = document.getElementById("chat-log");
      var readingEarlier = log && log.scrollHeight - log.scrollTop - log.clientHeight >= 48;
      if ((input && document.activeElement === input) || readingEarlier) {
        var notification = document.getElementById("chat-new-messages");
        if (!notification && log) {
          notification = document.createElement("button");
          notification.id = "chat-new-messages";
          notification.type = "button";
          notification.className = "chip";
          notification.textContent = "Có tin mới · Xem tin mới";
          notification.onclick = function () {
            var task = state.tasks.find(function (item) { return item.id === state.selected; });
            if (!task) return;
            pendingChat = "";
            renderChat(task, { forceScroll: true });
            var current = document.getElementById("chat-input");
            if (current) current.focus({ preventScroll: true });
          };
          log.parentElement.insertBefore(notification, log.nextSibling);
        }
        return;
      }
      pendingChat = "";
      var task = state.tasks.find(function (item) { return item.id === selected; });
      if (task) renderChat(task);
    }).withFailureHandler(function () {
      busy = false;
      if (stamp === window.__hubBootStamp) connectionNotice("Chưa tải được tin mới. Hệ thống sẽ thử lại sau khoảng 15 giây.");
    }).loadWorkspace(state.token);
  }
  var timer = setInterval(refreshConversation, 15000);
  document.addEventListener("visibilitychange", function () { if (!document.hidden) refreshConversation(); });
  window.addEventListener("online", refreshConversation);
  window.addEventListener("offline", function () { connectionNotice("Mất kết nối mạng. Tin mới sẽ được tải khi có mạng trở lại."); });
  window.addEventListener("pagehide", function () { clearInterval(timer); });
})();
