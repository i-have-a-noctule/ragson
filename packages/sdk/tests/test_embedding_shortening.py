import math

import pytest

from ragson_sdk.embeddings.shortening import shortened


def test_a_cut_vector_has_the_chosen_size_and_a_norm_of_one():
    cut = shortened((3.0, 4.0, 12.0), 2)

    assert cut == pytest.approx((0.6, 0.8))
    assert math.hypot(*cut) == pytest.approx(1.0)


def test_a_vector_that_is_already_shorter_stays_as_it_is():
    assert shortened((0.6, 0.8), 3) == (0.6, 0.8)


def test_a_cut_of_zeros_does_not_divide_by_zero():
    assert shortened((0.0, 0.0, 1.0), 2) == (0.0, 0.0)
