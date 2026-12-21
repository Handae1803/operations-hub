(function () {
  function key() { return "ap-task-options-" + String(state.me.account || state.me.name) + "-" + String(window.__hubBootStamp || "").split("|")[0]; }
  function read() { try { return JSON.parse(localStorage.getItem(key()) || "{}"); } catch (_) { return {}; } }
  function write(options) { localStorage.setItem(key(), JSON.stringify(options)); }
  function taskDecision(title, needsProgress, onSave) {
    var dialog = document.createElement("dialog");
    dialog.className = "task-decision-dialog";
    var form = document.createElement("form");
    var heading = document.createElement("h2"); heading.textContent = title;
    var label = document.createElement("label"); label.textContent = needsProgress ? "Phần cần bổ sung hoặc sửa" : "Kết quả đã thực hiện";
    var note = document.createElement("textarea"); note.required = true; note.maxLength = 450; note.rows = 5;
    label.appendChild(note);
    form.append(heading, label);
    var progress = document.createElement("input");
    if (needsProgress) {
      var progressLabel = document.createElement("label"); progressLabel.textContent = "Tiến độ hiện tại (%)";
      progress.type = "number"; progress.min = "0"; progress.max = "99"; progress.step = "1"; progress.required = true;
      progressLabel.appendChild(progress); form.appendChild(progressLabel);
    }
    var error = document.createElement("p"); error.setAttribute("role","alert"); form.appendChild(error);
    var footer = document.createElement("div");
    var cancel = document.createElement("button"); cancel.type = "button"; cancel.textContent = "Hủy";
    var save = document.createElement("button"); save.type = "submit"; save.textContent = "Gửi"; save.className = "primary";
    footer.append(cancel, save); form.appendChild(footer); dialog.appendChild(form); document.body.appendChild(dialog);
    var busy = false;
    cancel.onclick = function () { if (!busy) dialog.close(); };
    dialog.addEventListener("cancel", function (event) { if (busy) event.preventDefault(); });
    dialog.addEventListener("close", function () { dialog.remove(); });
    form.onsubmit = function (event) {
      event.preventDefault();
      if (busy || !note.value.trim()) { error.textContent = "Nhập nội dung trước khi gửi."; return; }
      busy = true; save.disabled = true; cancel.disabled = true; note.readOnly = true; progress.readOnly = true;
      save.textContent = "Đang gửi…";
      onSave(note.value.trim(), needsProgress ? Number(progress.value) : 100, function (failure) {
        if (!failure) { dialog.close(); return; }
        busy = false; save.disabled = false; cancel.disabled = false; note.readOnly = false; progress.readOnly = false;
        save.textContent = "Thử lại"; error.textContent = failure.message || "Chưa lưu được. Nội dung vẫn được giữ.";
      });
    };
    dialog.showModal(); note.focus();
  }
  function paint() {
    if (!window.state || !state.me) return;
    var main = document.getElementById("main");
    if (!main) return;
    var options = read();
    if (!document.getElementById("task-personal-options")) {
      var panel = document.createElement("details");
      panel.id = "task-personal-options";
      panel.className = "p-3 mb-3 border rounded-lg";
      var summary = document.createElement("summary");
      summary.textContent = "Ghim và nhắc việc";
      panel.appendChild(summary);
      var label = document.createElement("label");
      var input = document.createElement("input");
      input.type = "checkbox"; input.checked = options.reminders !== false;
      input.onchange = function () { var value = read(); value.reminders = input.checked; write(value); paintReminder(panel); };
      label.append(input, document.createTextNode(" Hiện nhắc việc quá hạn trong Giao việc"));
      panel.appendChild(label);
      var links = document.createElement("div");
      (options.pins || []).forEach(function (id) {
        var task = state.tasks.find(function (item) { return item.id === id; });
        if (!task) return;
        var button = document.createElement("button");
        button.type = "button"; button.className = "chip m-1"; button.textContent = task.title;
        button.onclick = function () { selectTask(id, true); };
        links.appendChild(button);
      });
      panel.appendChild(links);
      main.prepend(panel);
      paintReminder(panel);
    }
    var detail = document.getElementById("detail");
    var task = state.tasks.find(function (item) { return item.id === state.selected; });
    if (!detail || !task || detail.querySelector("[data-task-actions]")) return;
    var actions = document.createElement("div");
    actions.dataset.taskActions = "true"; actions.className = "flex gap-2 p-2";
    var pin = document.createElement("button");
    pin.type = "button"; pin.className = "chip";
    pin.textContent = (options.pins || []).includes(task.id) ? "Bỏ ghim việc" : "Ghim việc";
    pin.onclick = function () {
      var value = read(); var pins = value.pins || [];
      value.pins = pins.includes(task.id) ? pins.filter(function (id) { return id !== task.id; }) : pins.concat(task.id);
      try { write(value); document.getElementById("task-personal-options").remove(); actions.remove(); paint(); }
      catch (_) { alert("Không lưu được mục ghim trên trình duyệt."); }
    };
    actions.appendChild(pin);
    if (state.me.canManageTasks) {
      var remove = document.createElement("button");
      remove.type = "button"; remove.className = "chip"; remove.textContent = "Xóa công việc";
      remove.onclick = function () {
        if (!confirm("Xóa công việc “" + task.title + "”? Nội dung và trao đổi liên quan sẽ bị xóa.")) return;
        remove.disabled = true;
        google.script.run.withSuccessHandler(function () { state.selected = ""; state.phonePane = "list"; boot(); })
          .withFailureHandler(function (error) { remove.disabled = false; alert(error.message || "Chưa xóa được việc."); })
          .deleteWorkspaceTask(state.token, task.id);
      };
      actions.appendChild(remove);
    }
    var assigned = (task.people || []).includes(state.me.name);
    if (state.me.permissions.D1 || (assigned && state.me.permissions.A2)) {
      var completed = String(task.status || "").includes("Hoàn thành");
      var cancelled = String(task.status || "").includes("Hủy");
      if (!completed && !cancelled && !String(task.status).includes("Chờ xác nhận")) {
        ["Nhận việc", "Báo hoàn thành"].forEach(function (label, index) {
          var action = document.createElement("button");
          action.type = "button"; action.className = "chip"; action.textContent = label;
          action.onclick = function () {
            function send(note, progress, done) {
              action.disabled = true;
              var patch = index ? {status:"Đang làm",progress:100,requestCompletion:true,note:"Báo hoàn thành: " + note} : {status:"Đang làm",note:"Đã nhận việc."};
              google.script.run.withSuccessHandler(function () { if (done) done(); boot(); })
                .withFailureHandler(function (error) { action.disabled = false; if (done) done(error); else alert(error.message || "Chưa nhận được việc."); })
                .updateWorkspaceTask(state.token, task.id, patch);
            }
            if (index) taskDecision("Báo hoàn thành", false, send);
            else send("", 0);
          };
          actions.appendChild(action);
        });
      }
    }
    if (state.me.canManageTasks && String(task.status).includes("Chờ xác nhận")) {
      ["Xác nhận hoàn thành", "Yêu cầu làm tiếp"].forEach(function (label, index) {
        var decision = document.createElement("button");
        decision.type = "button"; decision.className = "chip"; decision.textContent = label;
        decision.onclick = function () {
          function saveDecision(note, progress, done) {
            decision.disabled = true;
            var patch = index ? {status:"Đang làm",progress:progress,note:"Yêu cầu làm tiếp: " + note} : {status:"Hoàn thành",progress:100,note:"Người quản lý đã xác nhận hoàn thành."};
            google.script.run.withSuccessHandler(function () { if (done) done(); boot(); })
              .withFailureHandler(function (error) { decision.disabled = false; if (done) done(error); else alert(error.message || "Chưa lưu được quyết định."); })
              .updateWorkspaceTask(state.token, task.id, patch);
          }
          if (index) taskDecision("Yêu cầu làm tiếp", true, saveDecision);
          else if (confirm("Xác nhận kết quả hoàn thành công việc này?")) saveDecision("",100);
        };
        actions.appendChild(decision);
      });
    }
    detail.prepend(actions);
  }
  function paintReminder(panel) {
    var previous = panel.querySelector("[data-reminder]"); if (previous) previous.remove();
    if (read().reminders === false) return;
    var count = state.tasks.filter(isLate).length;
    var note = document.createElement("p"); note.dataset.reminder = "true";
    note.textContent = count ? count + " công việc quá hạn trong phạm vi bạn được xem." : "Hiện không có công việc quá hạn.";
    panel.appendChild(note);
  }
  var pending = false;
  new MutationObserver(function () {
    if (pending) return;
    pending = true;
    requestAnimationFrame(function () { pending = false; paint(); });
  }).observe(document.body, {childList:true,subtree:true});
})();
