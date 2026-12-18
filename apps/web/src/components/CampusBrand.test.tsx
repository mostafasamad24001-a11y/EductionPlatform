import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { CampusBrand } from "./CampusBrand";

const locale = vi.hoisted(() => ({ language: "en" }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: () => locale.language === "ar" ? "كامبَس" : "Campus",
    i18n: locale,
  }),
}));

afterEach(cleanup);
beforeEach(() => { locale.language = "en"; });
const image = (container: HTMLElement) => container.querySelector("img");

describe("Campus identity", () => {
  it("uses the actual supplied emblem with one accessible name", () => {
    const { container } = render(<CampusBrand />);
    expect(screen.getByRole("img", { name: "Campus" })).toBeInTheDocument();
    expect(image(container)).toHaveAttribute("src", "/brand/campus-mark.png");
    expect(image(container)).toHaveAttribute("alt", "");
  });

  it.each([
    ["en", false, "campus-logo.png"],
    ["ar", false, "campus-logo-ar.png"],
    ["en", true, "campus-logo-light.png"],
    ["ar", true, "campus-logo-ar-light.png"],
  ] as const)("selects the supplied wordmark for %s, inverse %s", (language, inverse, file) => {
    locale.language = language;
    const { container } = render(<CampusBrand variant="wordmark" inverse={inverse} />);
    expect(image(container)).toHaveAttribute("src", `/brand/${file}`);
  });

  it("does not repeat the name for decorative identity beside an institution name", () => {
    render(<CampusBrand decorative />);
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("uses the inverse emblem on dark surfaces", () => {
    const { container } = render(<CampusBrand inverse />);
    expect(image(container)).toHaveAttribute("src", "/brand/campus-mark-light.png");
  });

  it("preserves a custom institution logo and recovers from a failed load", () => {
    const { container, rerender } = render(<CampusBrand imageSrc="/institution-a.png" label="Academy A" />);
    expect(screen.getByRole("img", { name: "Academy A" })).toBeInTheDocument();
    expect(image(container)).toHaveAttribute("src", "/institution-a.png");
    fireEvent.error(image(container)!);
    expect(image(container)).toHaveAttribute("src", "/brand/campus-mark.png");
    rerender(<CampusBrand imageSrc="/institution-b.png" label="Academy B" />);
    expect(image(container)).toHaveAttribute("src", "/institution-b.png");
    expect(screen.getByRole("img", { name: "Academy B" })).toBeInTheDocument();
  });

  it("does not retain the previous institution's image after it is removed", () => {
    const { container, rerender } = render(<CampusBrand imageSrc="/institution-a.png" />);
    rerender(<CampusBrand imageSrc={null} />);
    expect(image(container)).toHaveAttribute("src", "/brand/campus-mark.png");
  });
});
