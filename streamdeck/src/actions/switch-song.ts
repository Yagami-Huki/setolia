import streamDeck, {
    action,
    KeyDownEvent,
    SingletonAction,
    WillAppearEvent,
} from "@elgato/streamdeck";
import { JsonObject } from "@elgato/utils";

@action({ UUID: "com.logicboxworks.setolia.next" })
export class NextSong extends SingletonAction {
    override onWillAppear(
        _: WillAppearEvent<JsonObject>
    ): Promise<void> | void {}

    override async onKeyDown(_: KeyDownEvent<JsonObject>): Promise<void> {
        await fetch("http://127.0.0.1:8080/next", { method: "POST" });
    }
}
