// Core.JA_GetObjectKey — returns an object's id as text, for Core.ChangeLog's RecordKey when the
// record has no business key of its own.
//
// Definition (Claude's where the connection has compile_java, otherwise Josh's, Sitting A5;
// scaffold-core-module/reference/java-helpers.md): folder `993. Change Log`; one type parameter `RecordType`; one parameter `Record` of
// type parameter `RecordType` (an object of any entity); return type String. The next build
// generates
//   <checkout>\javasource\core\actions\JA_GetObjectKey.java
// with the field `private final IMendixObject Record` (seen on Ameristar Orion X, 11.15.0).
// Edit ONLY between the BEGIN/END USER CODE markers.

// ---- BEGIN USER CODE (executeAction body) ----
		if (this.Record == null) {
			throw new IllegalArgumentException("JA_GetObjectKey: Record is empty");
		}
		return String.valueOf(this.Record.getId().toLong());
// ---- END USER CODE ----
