// SPDX-License-Identifier: GPL-2.0-or-later

import Clutter from 'gi://Clutter';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as MessageList from 'resource:///org/gnome/shell/ui/messageList.js';

const FADE_MS = 150;

/**
 * The stacks of notifications in the calendar. The cards of a collapsed group lie
 * on top of each other, and are see-through now. The stylesheet draws only the lip
 * of a lower card; its contents have to go too.
 */
export class MessageStacks {
    constructor({hooks}) {
        this._hooks = hooks;
    }

    enable() {
        this._hooks.after(MessageList.NotificationMessageGroup.prototype,
            '_updateStackedMessagesFade', group => this._fadeStack(group));
        this._getGroups().forEach(group => this._fadeStack(group));
    }

    disable() {
        for (const group of this._getGroups())
            this._fade(group, () => true);
    }

    _getGroups() {
        const {_messageView} = Main.panel.statusArea.dateMenu._messageList;
        return [..._messageView._notificationSourceToGroup.values()];
    }

    _fadeStack(group) {
        this._fade(group, message => !message.has_style_pseudo_class('second-in-stack') &&
            !message.has_style_pseudo_class('lower-in-stack'));
    }

    _fade(group, isShown) {
        for (const message of group._notificationToMessage.values()) {
            message.child.ease({
                opacity: isShown(message) ? 255 : 0,
                duration: FADE_MS,
                mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            });
        }
    }
}
