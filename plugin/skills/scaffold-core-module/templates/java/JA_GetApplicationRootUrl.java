// Core.JA_GetApplicationRootUrl — returns the runtime's application root URL as a String.
//
// Definition (Josh, Sitting A4; the connection refuses Java action create and update on
// 11.15.0): folder `998. Configuration`, no parameters, return type String. Studio Pro writes
// this file from the definition at the next build. Edit ONLY the two user-code blocks below;
// paste each between the matching BEGIN/END markers of the generated file at
//   <checkout>\javasource\core\actions\JA_GetApplicationRootUrl.java
// If the generated file does not exist yet, build the app first
// (studio-pro-authoring/scripts/app-run.mjs), then paste.

// ---- BEGIN USER CODE (executeAction body) ----
		String url = com.mendix.core.Core.getConfiguration().getApplicationRootUrl();
		return url == null ? "" : url;
// ---- END USER CODE ----

// ---- BEGIN EXTRA CODE ----
// (none)
// ---- END EXTRA CODE ----
