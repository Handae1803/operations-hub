(function () {
  var lastSignature = "";
  function storageKey() {
    return "ap-task-chat-read-" + String(state.me.account || state.me.name) + "-" + String(window.__hubBootStamp || "").split("|")[0];
  }
  function renderInbox() {
    if (!window.state || !state.me) return;
    var main = document.getElementById("main");
    if (!main || state.view !== "work") return;
    var seen = {};
    try { seen = JSON.parse(localStorage.getItem(storageKey()) || "{}"); } catch (_) {}
    if (!seen || typeof seen !== "object" || Array.isArray(seen)) seen = {};
    var conversations = state.tasks.filter(function (task) { return !task.parentId; }).map(function (task) {
      var messages = (state.chats || {})[task.id] || [];
      var last = messages[messages.length - 1];
      return { task: task, last: last, messages: messages };
    });
    var selected = state.tasks.find(function (task) { return task.id === state.selected; });
    var chat = document.getElementById("chat-log");
    if (selected && chat && chat.getBoundingClientRect().height > 0 && getComputedStyle(chat.closest("#chat")).display !== "none" && !document.hidden) {
      var root = projectOf(selected);
      var messages = (state.chats || {})[root.id] || [];
      if (messages.length && chat.dataset.lastMessageId === messages[messages.length - 1].id && chat.scrollHeight - chat.scrollTop - chat.clientHeight < 48) {
        seen[root.id] = messages[messages.length - 1].id;
        try { localStorage.setItem(storageKey(), JSON.stringify(seen)); } catch (_) {}
      }
    }
    conversations.forEach(function (item) {
      var readIndex = item.messages.findIndex(function (message) { return message.id === seen[item.task.id]; });
      item.unread = item.messages.slice(readIndex + 1).filter(function (message) { return message.author !== state.me.name; }).length;
    });
    conversations.sort(function (a, b) { return Number(b.unread > 0) - Number(a.unread > 0) || (Date.parse(b.last && b.last.at) || 0) - (Date.parse(a.last && a.last.at) || 0); });
    var totalUnread = conversations.reduce(function (total, item) { return total + item.unread; }, 0);
    var signature = JSON.stringify([storageKey(), state.selected, conversations.map(function (item) { return [item.task.id,item.task.title,item.task.status,item.task.deadline,item.task.assignee,item.last && item.last.id,item.unread,seen[item.task.id]]; })]);
    var existing = document.getElementById("task-conversations");
    if (existing && signature === lastSignature) return;
    lastSignature = signature;
    var panel = document.createElement("details");
    panel.id = "task-conversations"; panel.className = "p-3 mb-3 border rounded-lg";
    panel.open = existing ? existing.open : false;
    var summary = document.createElement("summary"); summary.textContent = "Hội thoại công việc" + (totalUnread ? " · " + totalUnread + " tin chưa đọc" : ""); panel.appendChild(summary);
    conversations.forEach(function (item) {
      var button = document.createElement("button"); button.type = "button";
      button.className = "conversation-item";
      if (item.task.id === (selected && projectOf(selected).id)) button.setAttribute("aria-current", "true");
      var title = document.createElement("strong"); title.textContent = item.task.title;
      var preview = document.createElement("span");
      preview.textContent = item.last ? item.last.author + ": " + item.last.body : "Chưa có tin nhắn";
      var context = document.createElement("small");
      context.textContent = [item.task.assignee || "Chưa giao người phụ trách", item.task.status, item.task.deadline ? "Hạn " + item.task.deadline : ""].filter(Boolean).join(" · ");
      button.append(title, context, preview);
      if (item.unread > 0) {
        var badge = document.createElement("span"); badge.className = "conversation-unread"; badge.textContent = item.unread + " tin chưa đọc"; button.appendChild(badge);
      }
      if (item.last) { var time=document.createElement("small"); time.textContent=item.last.time; button.appendChild(time); }
      button.onclick = function () { selectTask(item.task.id, true); if (typeof phoneGo === "function") phoneGo("chat"); renderInbox(); };
      panel.appendChild(button);
    });
    if (!conversations.length) { var empty=document.createElement("p"); empty.textContent="Chưa có công việc để trao đổi."; panel.appendChild(empty); }
    if (existing) existing.replaceWith(panel); else (document.querySelector(".work-col-list") || main).prepend(panel);
  }
  var timer = setInterval(renderInbox, 2000);
  window.addEventListener("pagehide", function () { clearInterval(timer); });
})();
