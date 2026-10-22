// Core.JA_TestProof_Register — registers the test-proof endpoint when the test switch is on.
//
// Definition (Josh, Sitting A6; the connection refuses Java action create and update on
// 11.15.0): no parameters, return type Boolean, folder `995. Unit Tests` (Core). Studio Pro
// generates
//   <checkout>\javasource\core\actions\JA_TestProof_Register.java
// at the next build. Paste the block below between its BEGIN/END USER CODE markers; edit nothing
// else in that file. TestProofHandler.java goes next to it in core\impl\.
//
// Called from Core.ASU_Core_OnStartup after the Unit Testing start-up, inside a decision on
// @Core.CONST_IsTestEnv, with a Custom error handler (Critical on Core.Startup, continue).
// Returns true when it registered the handler, false when the switch is off.

// ---- BEGIN USER CODE (executeAction body) ----
		Object on = com.mendix.core.Core.getConfiguration().getConstantValue("Core.CONST_IsTestEnv");
		if (!Boolean.TRUE.equals(on)) {
			return false;
		}
		com.mendix.core.Core.addRequestHandler(core.impl.TestProofHandler.PATH, new core.impl.TestProofHandler());
		com.mendix.core.Core.getLogger("Core.Startup").info("Test-proof endpoint registered at /" + core.impl.TestProofHandler.PATH + "unit-tests (local only).");
		return true;
// ---- END USER CODE ----
