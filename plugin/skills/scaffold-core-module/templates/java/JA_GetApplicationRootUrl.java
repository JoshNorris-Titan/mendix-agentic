// Core.JA_GetApplicationRootUrl — returns the runtime's application root URL as a String.
//
// Studio Pro writes this file from the Java action's definition (no parameters, return type
// String) when the app next runs. Edit ONLY the two user-code blocks below; paste each between
// the matching BEGIN/END markers of the generated file at
//   <checkout>\javasource\core\actions\JA_GetApplicationRootUrl.java
// If the generated file does not exist yet, ask Josh to run the app once (or run it with the
// mendix_app handler where allowed), then paste.

// ---- BEGIN USER CODE (executeAction body) ----
		String url = com.mendix.core.Core.getConfiguration().getApplicationRootUrl();
		return url == null ? "" : url;
// ---- END USER CODE ----

// ---- BEGIN EXTRA CODE ----
// (none)
// ---- END EXTRA CODE ----
