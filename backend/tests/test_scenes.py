import pytest

from app import content
from tools.build_scenes import KINDS


def test_every_lesson_has_a_3d_scene():
    assert set(content.scenes()) == set(content.lesson_index())


@pytest.mark.parametrize("lid", sorted(content.scenes()))
def test_scene_is_well_formed(lid):
    s = content.scenes()[lid]
    ids = [n["id"] for n in s["nodes"]]
    assert len(ids) == len(set(ids)) and 3 <= len(ids) <= 7
    assert all(n["kind"] in KINDS and n["label"] for n in s["nodes"])
    spots = [(n["x"], n["z"]) for n in s["nodes"]]
    assert len(spots) == len(set(spots)), "two things in the same place"
    assert 3 <= len(s["steps"]) <= 5
    used = set()
    for st in s["steps"]:
        assert 10 <= len(st["text"]) <= 140
        assert st["paths"] and all(len(p) >= 2 for p in st["paths"])
        flat = {i for p in st["paths"] for i in p}
        assert flat <= set(ids) and set(st["down"]) <= set(ids)
        assert all(a != b for p in st["paths"] for a, b in zip(p, p[1:]))
        used |= flat | set(st["down"])
    assert used == set(ids), "a thing in the scene is never used: %s" % (set(ids) - used)


def test_messages_never_pass_through_a_broken_part():
    # a call may arrive at a broken part and fail there, but nothing can be relayed onward by it
    for lid, s in content.scenes().items():
        for st in s["steps"]:
            for p in st["paths"]:
                assert not (set(p[:-1]) & set(st["down"])), (lid, st["text"])


def test_the_lesson_api_returns_the_scene(client):
    assert client.get("/api/lessons/cache").json()["scene"]["steps"]
