(function(){
  var pending=false;
  new MutationObserver(function(){
    if(pending)return;
    pending=true;
    requestAnimationFrame(function(){
      pending=false;
      var input=document.getElementById("chat-input");
      if(!input || document.getElementById("chat-file"))return;
      var label=document.createElement("label");label.textContent="Đính kèm ảnh hoặc tệp (tối đa 5 MB)";
      var file=document.createElement("input");file.type="file";file.id="chat-file";file.accept=".jpg,.jpeg,.png,.webp,.pdf,.xls,.xlsx,.csv";
      var status=document.createElement("p");status.setAttribute("role","status");
      file.onchange=async function(){
        var selected=file.files[0];if(!selected)return;
        if(selected.size>5*1024*1024){status.textContent="Tệp vượt 5 MB.";file.value="";return;}
        status.textContent="Đã chọn "+selected.name+". Đang tải lên…";
        file.disabled=true;
        var task=state.selected;
        try{
          var body=new FormData();body.set("file",selected);body.set("projectId",String(window.__hubBootStamp||"").split("|")[0]);body.set("taskId",task);
          var response=await fetch("/api/task-attachment",{method:"POST",body:body});
          var data=await response.json();if(!response.ok)throw Error(data.error||"Chưa tải được tệp");
          if(state.selected!==task){status.textContent="Đã đổi việc. Hãy chọn lại tệp tại việc cần gửi.";return;}
          var link="/api/task-attachment?key="+encodeURIComponent(data.key);
          var text="Tệp: "+data.name+"\n"+link;
          if(input.value.trim())text=input.value.trim()+"\n"+text;
          if(text.length>500){status.textContent="Nội dung quá dài. Gửi phần chữ trước rồi đính kèm lại.";return;}
          input.value=text;input.dispatchEvent(new Event("input",{bubbles:true}));
          status.textContent="Tệp đã tải lên. Bấm Gửi để chia sẻ vào hội thoại.";
        }catch(error){status.textContent=error.message+" Chọn lại tệp để thử lại.";}
        finally{file.disabled=false;file.value="";}
      };
      label.appendChild(file);input.parentElement.append(label,status);
    });
  }).observe(document.body,{childList:true,subtree:true});
})();
