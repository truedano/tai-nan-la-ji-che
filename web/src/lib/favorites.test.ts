import { beforeEach, describe, expect, it } from "vitest";
import { loadFavorites, removeFavorite, saveFavorite } from "./favorites";

describe("favorites localStorage", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("starts empty and saves/removes favorites cleanly", () => {
    expect(loadFavorites()).toEqual([]);

    const afterAdd = saveFavorite({
      label: "家",
      address: "臺南市東區中華東路三段",
      lat: 22.9795,
      lng: 120.228,
    });
    expect(afterAdd).toHaveLength(1);
    expect(afterAdd[0]?.label).toBe("家");

    const afterSecond = saveFavorite({
      label: "公司",
      address: "臺南市安平區",
      lat: 22.99,
      lng: 120.18,
    });
    expect(afterSecond).toHaveLength(2);
    expect(afterSecond[1]?.id).toBeGreaterThan(afterSecond[0]!.id);

    const afterRemove = removeFavorite(afterAdd[0]!.id);
    expect(afterRemove).toHaveLength(1);
    expect(afterRemove[0]?.label).toBe("公司");
  });
});
