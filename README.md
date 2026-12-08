# Averis Durability System v0.2.0
Foundry VTT 14 only; targeted at D&D5e 5.3.3 only. English interface. No external modules required.

## Install
In Foundry Setup > Add-on Modules > Install Module, paste this manifest URL:
https://raw.githubusercontent.com/Daikaze/Averis-Durability-System/refs/heads/main/module.json

Alternatively, close Foundry, extract the `averis-durability-system` directory into your Foundry Data/modules directory, restart, and enable the module in Manage Modules. Open an Actor or weapon/armor/shield Item sheet and click the hammer in the header. Players with ownership may view the saved status; manual edits are GM-only. Enable tracking per item and set maximum Durability (default 3). Existing items are untouched until enabled.

## Rules
- Weapons: a Natural 1 loses one Durability. Armor: a received critical hit loses one Durability. Shields: a received critical hit advances one Damage Level directly. At depletion, the next listed level begins with maximum Durability. The GM decides when exhausted Battleworn gear becomes Broken (the earlier rules did not specify an automatic breakpoint).
- Scratched: armor/shield -1 AC; weapon removes its ability modifier from attack rolls. Worn Down: -2 AC; weapon removes its ability modifier from damage rolls. Battleworn: -3 AC; weapon -3 attack and damage. Levels are not cumulative. Broken is GM-controlled and blocks standard activity use.
- Common, Intact item only: Mending restores one Durability. A Repair Kit must match the item's rarity; a Blacksmith/Armorsmith repair takes one day. The GM confirms the requirements and enters the resulting condition; no invented costs, repair amounts or quality table.

## Automation and limitations
- Optional Automatic weapon Natural 1 setting (off initially) uses the D&D5e postRollAttack hook and the selected d20 result; no Midi-QOL dependency. Turn it on after testing your rolling workflow. Manual armor/shield damage avoids guessing which item absorbed a critical hit. GM must confirm a critical attack actually hit.
- Armor/shield AC penalties are implemented as module-owned transfer Active Effects, using D&D5e 5.3.3 native equipped-item effect suppression. Weapon-specific modifiers are displayed as reminders and applied manually; global actor attack bonuses would incorrectly affect other weapons. Broken gear is not automatically unequipped; its physical handling remains GM-controlled.
- Repair Kit inventory consumption and smith time are GM-adjudicated. No automatic purchases or item deletion. Source item data and other effects are not overwritten.
- Syntax and pure rules unit tests are run locally and in CI. Actual Foundry v14/D&D5e 5.3.3 runtime, item-sheet integration, Active Effects and MIDI-QOL compatibility need in-world testing. The manifest's v14 target is not a claim of live compatibility verification.

API documentation: https://github.com/foundryvtt/dnd5e/wiki/Hooks ; https://github.com/foundryvtt/dnd5e/wiki/Active-Effect-Guide ; https://foundryvtt.com/api/v14/classes/foundry.applications.sheets.ItemSheetV2.html

## v0.1.1
- Manifest targets exactly D&D5e 5.3.3, retaining Foundry v14 only. No flag schema change.
- Checked the tagged 5.3.3 attack hook, equipment schema and AC formula field against upstream source. Equipped-state suppression is handled by the system; legacy sheet hooks are also supported. Existing module-created AC effects are resynchronized when GM saves the item's Durability settings.

## v0.1.2 — Installer packaging
The automatic installer ZIP contains module.json at its archive root. For manual installation, create Data/modules/averis-durability-system and extract the ZIP contents into that directory. The explicit D&D5e dependency manifest points to the 5.3.3 tag. Core and system version restrictions are unchanged.

## v0.2.0 — Instant GM repairs and automatic penalties
- GM Full Repair instantly restores Intact and maximum Durability; Actor manager has GM Repair Selected, GM Repair All and Resync Effects. No kit, cost, rarity, time or confirmation for GM override. Rule-based repairs remain available. Only tracked items are repaired.
- Standard D&D5e 5.3.3 postBuildAttackRollConfig / postBuildDamageRollConfig hooks apply weapon-specific penalties before roll evaluation (no global actor attack penalty). Base/primary damage gets the modifier once. Custom damage formulas without @mod and third-party roll paths that bypass native hooks may require manual handling. Broken weapon rolls are blocked via native pre-roll hooks.
- AC uses one actor-owned module effect totaling equipped tracked armor/shield penalties. Flat AC uses ac.flat; other calculations use ac.bonus. Legacy item effects are removed during synchronization. Recalculate on equip/unequip, AC calculation changes and item creation/deletion, and on active GM ready for tracked world actors. For synthetic tokens or stale data use Actor > Durability > Resync Effects. Broken armor remains GM-adjudicated as before.
- Source-level verification against D&D5e release-5.3.3 and unit tests; not a live Foundry runtime or Midi-QOL test. Earlier documentation about manual weapon penalties and item transfer effects is superseded by v0.2.0.

## v0.3.0 — Automatic critical tracking
- One-time migration enables automatic Natural 1 and critical defense tracking, including worlds where the earlier default was disabled. Per-item Enable tracking is still required; previously opted-out equipment is not silently changed.
- Native attack chat messages capture weapon and target UUIDs before the roll. Active GM handles posted Natural 1 rolls and single-target critical hits; native non-chat attack fallback operates locally when eligible. When no GM is connected, only the rolling owner may process their weapon. Defense changes require an active GM.
- Equipped tracked armor loses one point and equipped tracked shields advance one level per confirmed critical hit. Both receive the penalty if both are equipped (implementation choice). Native multi-target rolls without confirmed target mapping are intentionally not guessed. Midi-QOL RollComplete adapter uses hitTargets and relays via the attack/item chat message if writable; it requires live validation and may not work on every Midi-QOL version. When Midi-QOL is active, native defense processing is bypassed to avoid duplicate damage. Weapon penalties apply during native roll construction with pre-roll and post-build paths. No arbitrary changes to source weapon bonuses.
- AC synchronizes automatically on item flag changes, equip and repair. New script filename avoids stale browser cache. Source tests are not live Foundry or Midi-QOL tests.

## v0.4.0 — Player durability visibility
Tracked weapons, armor and shields show their current/max durability and damage level beside the item name in native inventory rows, and in the item sheet header. The badge provides the penalty as accessible text and a tooltip where supported. The hammer button opens a read-only view for owners; the player's Actor manager lists only tracked equipment and its penalties, while GMs retain access to all supported items. Open sheet indicators refresh on item updates on every client. No repair/management privileges are added, and no existing item flags or rules are changed. Native D&D5e 5.3.3 inventory selectors and best-effort third-party sheet support are included; live Foundry/Tidy testing is still needed.

## v0.4.1 — Player window hotfix
Player item and actor entry points now open a native ApplicationV2 / Handlebars window instead of DialogV2. A dedicated template displays tracked equipment, durability, condition and penalty, with an explicit empty state. Player windows rerender after item changes, and use existing owner permission checks. GM dialogs, repair controls, automation and stored flags are unchanged. Tested through mocked application context and template checks; live Foundry rendering is still required.
