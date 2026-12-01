import streamDeck from "@elgato/streamdeck";
import { NextSong } from "./actions/switch-song";

// "info" keeps failed requests in the log without recording every message between Stream Deck and the plugin.
streamDeck.logger.setLevel("info");

// Register actions
streamDeck.actions.registerAction(new NextSong());

// Finally, connect to the Stream Deck.
streamDeck.connect();
