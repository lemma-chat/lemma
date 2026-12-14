import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { APIError, MessengerAPI } from "@comamessenger/core";
import i18n from "../i18n";
import { InviteScreen } from "./InviteScreen";

afterEach(cleanup);

function setup(handle = "panther") {
  const api = new MessengerAPI("");
  const accept = vi.spyOn(api, "acceptInvitation");
  const onError = vi.fn();
  const { container } = render(
    <InviteScreen
      api={api}
      token="example"
      workspaceName="Demo"
      error=""
      onError={onError}
      onAuthenticated={vi.fn()}
    />,
  );
  const form = container.querySelector("form")!;
  const field = (name: string) =>
    form.querySelector<HTMLInputElement>(`[name="${name}"]`)!;
  const fill = (name: string, value: string) =>
    fireEvent.change(field(name), { target: { value } });
  fill("display_name", "Алиса");
  fill("handle", handle);
  fill("password", "example-secret");
  return { accept, onError, field, fill, submit: () => fireEvent.submit(form) };
}

it("keeps the invitation editable for a malformed or taken handle", async () => {
  const { accept, field, fill, submit } = setup("Алиса");
  expect(screen.getByText(i18n.t("joinHandleHint"))).toBeVisible();
  submit();
  expect(accept).not.toHaveBeenCalled();
  expect(screen.getByRole("alert")).toHaveTextContent(
    i18n.t("joinHandleInvalid"),
  );
  fill("handle", "@Alice");
  accept.mockRejectedValueOnce(
    new APIError(422, "validation_failed", "handle is already in use"),
  );
  submit();
  expect(accept).toHaveBeenCalledWith(
    "example",
    expect.objectContaining({ handle: "alice" }),
  );
  expect(await screen.findByRole("alert")).toHaveTextContent(
    i18n.t("joinHandleTaken"),
  );
  expect(field("password")).toHaveValue("example-secret");
  fill("handle", "alice2");
  expect(screen.queryByRole("alert")).toBeNull();
  expect(field("display_name")).toHaveValue("Алиса");
});

it("does not treat an unknown validation error as an expired invitation", async () => {
  const { accept, onError, field, submit } = setup();
  accept.mockRejectedValueOnce(
    new APIError(422, "validation_failed", "validation error"),
  );
  submit();
  await waitFor(() =>
    expect(onError).toHaveBeenCalledWith(i18n.t("errorValidation")),
  );
  expect(field("handle")).toBeEnabled();
  expect(screen.queryByText(i18n.t("invitationInvalidTitle"))).toBeNull();
});

it("shows the invalid link screen for a revoked invitation", async () => {
  const { accept, submit } = setup();
  accept.mockRejectedValueOnce(new APIError(410, "invitation_invalid", "gone"));
  submit();
  expect(
    await screen.findByText(i18n.t("invitationInvalidTitle")),
  ).toBeVisible();
});

it("uses the handle_taken code independent of the server language", async () => {
  const { accept, field, submit } = setup();
  accept.mockRejectedValueOnce(
    new APIError(422, "handle_taken", "unavailable"),
  );
  submit();
  expect(await screen.findByRole("alert")).toHaveTextContent(
    i18n.t("joinHandleTaken"),
  );
  expect(field("password")).toHaveValue("example-secret");
});

it("retains input after a network failure and explains a short password", async () => {
  const { accept, fill, submit, onError, field } = setup();
  fill("password", "abc");
  submit();
  expect(screen.getByRole("alert")).toHaveTextContent(
    i18n.t("passwordMinimumHint", { minimum: 10 }),
  );
  expect(accept).not.toHaveBeenCalled();
  fill("password", "example-secret");
  accept.mockRejectedValueOnce(new TypeError("offline"));
  submit();
  await waitFor(() => expect(field("password")).toBeEnabled());
  expect(onError.mock.calls.at(-1)?.[0]).toBeTruthy();
  expect(field("display_name")).toHaveValue("Алиса");
});
