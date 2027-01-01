import {test} from "node:test";
import assert from "node:assert/strict";
import {parseAssistantAction, actionLabel, actionPage, actionCommand, isActionConfirmation, isActionCancellation} from "../src/assistantActions.ts";
test("valid actions map exclusively to app-defined behavior", () => {
  const nav = parseAssistantAction({kind:"navigate",value:"saved"});
  assert.equal(actionPage(nav), 7);
  assert.equal(actionLabel(nav), "Open Saved");
  assert.equal(actionCommand(parseAssistantAction({kind:"recommend",value:"tv"})), "recommend tv");
  const select = parseAssistantAction({kind:"select",value:"2"});
  assert.equal(actionLabel(select, ["First", "Second"]), "Select Second");
  assert.equal(actionLabel(select, ["First"]), null);
  assert.equal(actionCommand(select), "number 2");
  assert.equal(actionLabel(parseAssistantAction({kind:"set_mood",value:"Sad"})), "Set your selected mood to Sad");
});
test("reject unknown and mismatched actions, arbitrary code and extra fields", () => {
  for (const action of [null, [], {kind:"navigate",value:"constructor"}, {kind:"navigate",value:"camera"},
    {kind:"set_mood",value:"Unknown"}, {kind:"recommend",value:"Happy"}, {kind:"select",value:2},
    {kind:"navigate",value:"saved",shell:"run"}, {kind:"execute",value:"anything"}]) {
    assert.equal(parseAssistantAction(action), null);
  }
});
test("only explicit confirmation or cancellation can accept a proposed action", () => {
  assert.equal(isActionConfirmation("Confirm action."), true);
  assert.equal(isActionConfirmation("yes"), false);
  assert.equal(isActionConfirmation("Do not confirm action"), false);
  assert.equal(isActionCancellation("cancel action"), true);
});
