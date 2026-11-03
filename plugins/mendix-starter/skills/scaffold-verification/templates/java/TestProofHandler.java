// The test-proof endpoint: GET <app>/test-proof/unit-tests
// Returns every row of UnitTesting.UnitTest (name, result, last run, message, last step) as JSON,
// so run-unit-tests.mjs can prove which tests ran in this run instead of trusting a count.
//
// Copy to <checkout>\javasource\core\impl\TestProofHandler.java (a file of our own, not a
// generated one; Studio Pro never overwrites it). Registered by Core.JA_TestProof_Register,
// which Core.ASU_Core_OnStartup calls only when Core.CONST_IsTestEnv is true.
//
// Refuses (404, no body) unless ALL of these hold, checked on every request:
//   1. Core.CONST_IsTestEnv is true;
//   2. the caller is this machine (loopback address) and no proxy header is present;
//   3. header X-Test-Proof-Password equals UnitTesting.RemoteApiPassword (non-empty).
// Read-only: it never writes. Ran on Ameristar Orion X (Studio Pro 11.15.0): 17 of 17 tests
// proven, 200 with the password, 404 without.
package core.impl;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;

import com.mendix.core.Core;
import com.mendix.externalinterface.connector.RequestHandler;
import com.mendix.logging.ILogNode;
import com.mendix.m2ee.api.IMxRuntimeRequest;
import com.mendix.m2ee.api.IMxRuntimeResponse;
import com.mendix.systemwideinterfaces.core.IContext;
import com.mendix.systemwideinterfaces.core.IMendixObject;

public class TestProofHandler extends RequestHandler {
	public static final String PATH = "test-proof/";
	private static final ILogNode LOG = Core.getLogger("Core.TestData");
	private static final String[] REQUIRED = { "Name", "Result", "LastRun" };
	private static final String[] OPTIONAL = { "ResultMessage", "LastStep" };

	@Override
	public void processRequest(IMxRuntimeRequest request, IMxRuntimeResponse response, String path) throws Exception {
		if (!allowed(request)) {
			response.setStatus(404);
			return;
		}
		String p = path == null ? "" : path.replaceAll("^/+|/+$", "");
		if (!p.endsWith("unit-tests")) {
			response.setStatus(404);
			return;
		}
		IContext ctx = Core.createSystemContext();
		List<IMendixObject> rows = Core.createXPathQuery("//UnitTesting.UnitTest").execute(ctx);
		List<String> missing = new ArrayList<>();
		StringBuilder sb = new StringBuilder();
		sb.append("{\"serverTime\":").append(System.currentTimeMillis()).append(",\"tests\":[");
		boolean first = true;
		for (IMendixObject row : rows) {
			if (!first) sb.append(',');
			first = false;
			sb.append('{');
			appendMember(sb, ctx, row, "name", "Name", missing, true);
			appendMember(sb, ctx, row, "result", "Result", missing, false);
			appendMember(sb, ctx, row, "lastRun", "LastRun", missing, false);
			appendMember(sb, ctx, row, "message", "ResultMessage", missing, false);
			appendMember(sb, ctx, row, "lastStep", "LastStep", missing, false);
			sb.append('}');
		}
		sb.append("],\"missingMembers\":[");
		for (int i = 0; i < missing.size(); i++) sb.append(i > 0 ? "," : "").append(quote(missing.get(i)));
		sb.append("]}");
		byte[] out = sb.toString().getBytes(StandardCharsets.UTF_8);
		response.setStatus(200);
		response.setContentType("application/json; charset=utf-8");
		response.getOutputStream().write(out);
	}

	private static boolean allowed(IMxRuntimeRequest request) {
		try {
			if (!Boolean.TRUE.equals(Core.getConfiguration().getConstantValue("Core.CONST_IsTestEnv"))) return false;
			String addr = request.getHttpServletRequest().getRemoteAddr();
			boolean loopback = isLoopback(addr);
			if (!loopback) return false;
			if (request.getHeader("X-Forwarded-For") != null || request.getHeader("Forwarded") != null) return false;
			Object expected = Core.getConfiguration().getConstantValue("UnitTesting.RemoteApiPassword");
			String given = request.getHeader("X-Test-Proof-Password");
			if (!(expected instanceof String) || ((String) expected).isEmpty() || given == null) return false;
			return MessageDigest.isEqual(((String) expected).getBytes(StandardCharsets.UTF_8), given.getBytes(StandardCharsets.UTF_8));
		} catch (Exception e) {
			LOG.warn("Test-proof request refused: " + e.getMessage());
			return false;
		}
	}

	// Any loopback form the servlet reports: 127.x, ::1, 0:0:0:0:0:0:0:1, bracketed or with a
	// zone (Windows sends "localhost" over IPv6). Parsing a literal address never looks it up.
	private static boolean isLoopback(String addr) {
		if (addr == null || addr.isEmpty()) return false;
		String a = addr.trim();
		if (a.startsWith("[") && a.endsWith("]")) a = a.substring(1, a.length() - 1);
		int zone = a.indexOf('%');
		if (zone >= 0) a = a.substring(0, zone);
		if (!a.matches("[0-9a-fA-F:.]+")) return false;
		try {
			return java.net.InetAddress.getByName(a).isLoopbackAddress();
		} catch (Exception e) {
			return false;
		}
	}

	private static void appendMember(StringBuilder sb, IContext ctx, IMendixObject row, String key, String member,
			List<String> missing, boolean firstKey) {
		if (!firstKey) sb.append(',');
		sb.append(quote(key)).append(':');
		if (!row.hasMember(member)) {
			if (!missing.contains(member)) missing.add(member);
			sb.append("null");
			return;
		}
		Object v = row.getValue(ctx, member);
		if (v == null) sb.append("null");
		else if (v instanceof Date) sb.append(((Date) v).getTime());
		else if (v instanceof Number || v instanceof Boolean) sb.append(v.toString());
		else sb.append(quote(v.toString()));
	}

	private static String quote(String s) {
		// JSON string escaping, written with char codes so no escape sequence can be mangled
		// when this template is copied: 34 = double quote, 92 = backslash.
		final char quoteChar = (char) 34;
		final char backslash = (char) 92;
		StringBuilder b = new StringBuilder().append(quoteChar);
		for (char c : s.toCharArray()) {
			if (c == quoteChar || c == backslash) {
				b.append(backslash).append(c);
			} else if (c < 0x20) {
				b.append(backslash).append('u').append(String.format("%04x", (int) c));
			} else {
				b.append(c);
			}
		}
		return b.append(quoteChar).toString();
	}
}
