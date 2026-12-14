import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import FileTree from "./FileTree";

describe("FileTree", () => {
  it("displays readable file sizes and leaves missing sizes blank", () => {
    render(
      <FileTree
        tree={[
          { type: "blob", path: "small.txt", size: 850 },
          { type: "blob", path: "src/main.js", size: 12288 },
          { type: "blob", path: "assets/image.png", size: 1474560 },
          { type: "blob", path: "unknown.bin" },
        ]}
        onSelect={vi.fn()}
      />,
    );

    expect(screen.getByText("850 B")).toBeInTheDocument();
    expect(screen.getByText("12 KB")).toBeInTheDocument();
    expect(screen.getByText("1.4 MB")).toBeInTheDocument();
    expect(screen.queryByText("undefined")).not.toBeInTheDocument();
  });

  it("preserves file selection and filtering", () => {
    const onSelect = vi.fn();
    render(
      <FileTree
        tree={[
          { type: "blob", path: "src/main.js", size: 1024 },
          { type: "blob", path: "README.md", size: 2048 },
        ]}
        onSelect={onSelect}
      />,
    );

    fireEvent.change(screen.getByPlaceholderText("Filter files…"), {
      target: { value: "main" },
    });
    expect(screen.queryByText("README.md")).not.toBeInTheDocument();

    fireEvent.click(screen.getByText("main.js"));
    expect(onSelect).toHaveBeenCalledWith("src/main.js");
  });
});
