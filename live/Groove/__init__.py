# SPDX-License-Identifier: GPL-2.0-or-later
"""Groove: Live's clips on a phone. A control surface that talks to Groove Link on this computer. Choose it in Live's
Settings → Link, Tempo & MIDI → Control Surface; Input and Output stay at None."""


def create_instance(c_instance):
    from .surface import Groove

    return Groove(c_instance)
