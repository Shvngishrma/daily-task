import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { App } from "../App.jsx";

afterEach(cleanup);
const notes = [
  {
    id: "one",
    title: "First thought",
    body: "Remember this.",
    category: "Personal",
    date: "Today",
    role: "Owner",
  },
  {
    id: "two",
    title: "Shared reading",
    body: "Read only.",
    category: "Shared",
    date: "Today",
    role: "Viewer",
  },
];
function service() {
  return {
    load: vi.fn(async ({ fail } = {}) => {
      if (fail) throw new Error("offline");
      return notes;
    }),
    save: vi.fn(async (note) => note),
    create: vi.fn(),
  };
}

describe("workspace states", () => {
  it("shows loading, ready, and a useful empty search state", async () => {
    let resolve;
    const vault = service();
    vault.load.mockImplementation(
      () =>
        new Promise((r) => {
          resolve = r;
        }),
    );
    render(<App vault={vault} />);
    expect(screen.getByText("Opening your notes")).toBeInTheDocument();
    resolve(notes);
    await screen.findByText("First thought", { selector: ".card-title" });
    await userEvent.type(
      screen.getByRole("textbox", { name: "Search notes" }),
      "no matches",
    );
    expect(screen.getByText("Nothing here just yet")).toBeInTheDocument();
  });

  it("shows an error and recovers on retry", async () => {
    const vault = service();
    render(<App vault={vault} />);
    await screen.findByText("First thought", { selector: ".card-title" });
    await userEvent.click(
      screen.getByRole("button", { name: "Simulate error" }),
    );
    expect(await screen.findByText("Couldn’t load notes")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(
      await screen.findByText("First thought", { selector: ".card-title" }),
    ).toBeInTheDocument();
  });

  it("shows viewer permissions, saves owner edits and hides content on lock", async () => {
    const vault = service();
    render(<App vault={vault} />);
    await screen.findByText("First thought", { selector: ".card-title" });
    await userEvent.click(
      screen.getByRole("button", { name: /Shared reading/ }),
    );
    expect(screen.getByRole("button", { name: "Edit note" })).toBeDisabled();
    await userEvent.click(
      screen.getByRole("button", { name: /First thought/ }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Edit note" }));
    const body = screen.getByRole("textbox", { name: "Note body" });
    await userEvent.clear(body);
    await userEvent.type(body, "Updated text");
    await userEvent.click(screen.getByRole("button", { name: "Save note" }));
    await waitFor(() =>
      expect(vault.save).toHaveBeenCalledWith(
        expect.objectContaining({ body: "Updated text" }),
      ),
    );
    expect(
      await screen.findByText("Updated text", { selector: ".document-text" }),
    ).toBeInTheDocument();
    await userEvent.click(
      screen.getAllByRole("button", { name: "Lock this view" })[0],
    );
    expect(screen.getByText("Your view is locked.")).toBeInTheDocument();
    expect(screen.queryByText("Updated text")).not.toBeInTheDocument();
  });
});
