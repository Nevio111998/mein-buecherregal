(() => {
  const narrow = matchMedia("(max-width: 940px)");
  const rail = $("rail"), drawer = $("drawer"), toggle = $("toggleRail");
  function layout(){
    drawer.close();
    (narrow.matches ? drawer : $("railSlot")).append(rail);
  }
  function showRail(show){
    document.body.classList.toggle("folded", !show);
    toggle.setAttribute("aria-expanded", String(show));
  }
  $("filterToggle").onclick = e => {
    const button = e.currentTarget;
    button.setAttribute("aria-expanded", String(button.getAttribute("aria-expanded") !== "true"));
  };
  layout();
  narrow.addEventListener("change", layout);
  showRail(localStorage.getItem("shelf_nav") !== "closed");
  toggle.onclick = () => {
    const show = document.body.classList.contains("folded");
    showRail(show);
    localStorage.setItem("shelf_nav", show ? "open" : "closed");
  };
  rail.addEventListener("click", e => {
    if(drawer.open && e.target.closest("button")) drawer.close();
  }, true);
  $("dock").onclick = e => {
    const id = e.target.closest("button")?.dataset.go;
    if(id==="menu") drawer.showModal();
    else if(id==="shelves"){
      if(window.Home?.leave())return;
      $("shelves").scrollIntoView();
      $("search").focus({preventScroll:true});
    } else if(id) $(id).click();
  };
  $("appearanceBtn").onclick = () => $("appearance").showModal();
  $("backupDue").onclick = () => $("moreExportBtn").click();
})();
