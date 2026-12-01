import streamDeck from "@elgato/streamdeck";
import { NextSong } from "./actions/switch-song";

// We can enable "trace" logging so that all messages between the Stream Deck, and the plugin are recorded. When storing sensitive information
streamDeck.logger.setLevel("trace");

// Register actions
streamDeck.actions.registerAction(new NextSong());

// Finally, connect to the Stream Deck.
streamDeck.connect();
