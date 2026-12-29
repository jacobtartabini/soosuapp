import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Link, MemoryRouter } from "react-router-dom";
import RouteAnnouncer, { siteTitleFor } from "./RouteAnnouncer";

afterEach(cleanup);

describe("RouteAnnouncer", () => {
  it("names public, member and unknown pages", () => {
    expect(siteTitleFor("/")).toBe("Special Olympics at Ohio State");
    expect(siteTitleFor("/contact/")).toBe("Contact · Special Olympics at Ohio State");
    expect(siteTitleFor("/app/rides")).toBe("Rides · SOOSU");
    expect(siteTitleFor("/nope")).toContain("Page not found");
  });

  it("moves focus to the new page and scrolls to the top", () => {
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    render(
      <MemoryRouter initialEntries={["/"]}>
        <RouteAnnouncer />
        <Link to="/contact">Contact</Link>
        <main id="main-content" tabIndex={-1} />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole("link", { name: "Contact" }));
    expect(document.title).toContain("Contact");
    expect(document.activeElement?.id).toBe("main-content");
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
  });
});
