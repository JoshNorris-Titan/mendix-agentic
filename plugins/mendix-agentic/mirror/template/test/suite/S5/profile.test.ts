/**
 * The profile class on #root (src/app/profile.ts): the client's own device test over a user agent,
 * `?device=` as the mirror's override, and `applyProfile` writing exactly one `profile-*` class.
 */
import { describe, expect, it } from "vitest";
import { applyProfile, currentProfile, profileForDevice } from "../../../src/app/profile.ts";

const DESKTOP = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
const IPAD = "Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
const ANDROID_PHONE = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36";
const ANDROID_TABLET = "Mozilla/5.0 (Linux; Android 14; SM-X900) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15";

describe("profileForDevice is the client's isPhone / isTablet", () => {
  it.each([
    ["a Windows desktop", DESKTOP, 0, "desktop"],
    ["an iPhone", IPHONE, 5, "phone"],
    ["an Android phone", ANDROID_PHONE, 5, "phone"],
    ["an iPad", IPAD, 5, "tablet"],
    ["an Android tablet (Android, not Mobile)", ANDROID_TABLET, 5, "tablet"],
    ["iPadOS posing as a Mac (touch points)", MAC, 5, "tablet"],
    ["a real Mac (no touch)", MAC, 0, "desktop"],
  ] as const)("%s", (_n, ua, touch, want) => {
    expect(profileForDevice(ua, touch)).toBe(want);
  });
});

describe("currentProfile", () => {
  it("never reads the window width: the user agent decides", () => {
    expect(currentProfile("", { userAgent: DESKTOP, maxTouchPoints: 0 })).toBe("desktop");
  });
  it("?device= overrides, and an unknown value is ignored", () => {
    expect(currentProfile("?device=phone", { userAgent: DESKTOP, maxTouchPoints: 0 })).toBe("phone");
    expect(currentProfile("?device=tablet", { userAgent: DESKTOP, maxTouchPoints: 0 })).toBe("tablet");
    expect(currentProfile("?device=watch", { userAgent: IPHONE, maxTouchPoints: 5 })).toBe("phone");
  });
});

describe("applyProfile", () => {
  it("leaves exactly one profile class, keeping the root's others", () => {
    const root = document.createElement("div");
    root.className = "keep";
    applyProfile(root, "tablet");
    applyProfile(root, "phone");
    expect([...root.classList].sort()).toEqual(["keep", "profile-phone"]);
  });
});
