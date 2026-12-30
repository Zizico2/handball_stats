"use client";
import { Stack } from "@astryxdesign/core/Stack";
import { SignInButton, SignUpButton } from "@clerk/nextjs";
import { Action, Page } from "./ui/Court";
export default function SignedOutEntry() {
  return (
    <Page title="Arcazzi">
      <Stack gap={3} maxWidth={420}>
        <h2>Handball match tracker</h2>
        <p>Manage your squad, record events and export your match log.</p>
        <SignInButton mode="modal">
          <Action variant="primary">Sign in</Action>
        </SignInButton>
        <SignUpButton mode="modal">
          <Action>Create account</Action>
        </SignUpButton>
      </Stack>
    </Page>
  );
}
