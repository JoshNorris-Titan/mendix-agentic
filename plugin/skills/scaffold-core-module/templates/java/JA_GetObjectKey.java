// Core.JA_GetObjectKey — returns an object's id as text, for Core.ChangeLog's RecordKey when the
// record has no business key of its own.
//
// Definition (over the connection, then read back): one type parameter `RecordType`; one
// parameter `Record` of type `CodeActions$ParameterizedEntityType` bound to `RecordType`
// (an object of any entity); return type String. Studio Pro then generates
//   <checkout>\javasource\core\actions\JA_GetObjectKey.java
// with a field for the parameter. The field's exact name and type in the generated file are
// unverified on 11.15 (expected: `IMendixObject Record`); adjust the line below to match.
// Edit ONLY between the BEGIN/END USER CODE markers.

// ---- BEGIN USER CODE (executeAction body) ----
		if (this.Record == null) {
			throw new IllegalArgumentException("JA_GetObjectKey: Record is empty");
		}
		return String.valueOf(this.Record.getId().toLong());
// ---- END USER CODE ----
