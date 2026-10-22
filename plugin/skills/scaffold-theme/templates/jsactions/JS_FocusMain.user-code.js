	// BEGIN USER CODE
	// Skip link target: move keyboard focus to the layout's main region, so the
	// next Tab lands on the page content instead of the header and menu.
	// Layout_Main renders cntMain with render mode "Main" and class {{PREFIX}}-main.
	const main = document.querySelector("main.{{PREFIX}}-main") || document.querySelector("main");
	if (!main) {
		return;
	}
	if (!main.hasAttribute("tabindex")) {
		main.setAttribute("tabindex", "-1");
	}
	main.focus();
	// END USER CODE
