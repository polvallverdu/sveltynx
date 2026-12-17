// Sveltynx's DynamicsCompressorNode: its curve, against the spec's formulas.
#include <nodes/DynamicsCompressorNode.h>

#include <gtest/gtest.h>

using sveltynx::DynamicsCompressorNode;

TEST(DynamicsCompressorCurve, BelowTheKneeNothingChanges) {
  EXPECT_FLOAT_EQ(DynamicsCompressorNode::curve(-60.0f, -24.0f, 30.0f, 12.0f), -60.0f);
}

TEST(DynamicsCompressorCurve, AboveTheKneeTheRatioHolds) {
  // 12 dB over the threshold comes out 1 dB over it, at 12:1.
  EXPECT_FLOAT_EQ(DynamicsCompressorNode::curve(-12.0f, -24.0f, 0.0f, 12.0f), -23.0f);
}

TEST(DynamicsCompressorCurve, TheKneeJoinsBothSidesSmoothly) {
  const float threshold = -24.0f;
  const float knee = 30.0f;
  const float ratio = 12.0f;
  const float start = threshold - knee / 2;
  const float end = threshold + knee / 2;
  EXPECT_NEAR(DynamicsCompressorNode::curve(start, threshold, knee, ratio), start, 1e-4);
  EXPECT_NEAR(DynamicsCompressorNode::curve(end, threshold, knee, ratio), threshold + (end - threshold) / ratio, 1e-4);
  // Never louder than the input, and rising with it.
  float last = -1000.0f;
  for (float level = -60.0f; level <= 0.0f; level += 0.5f) {
    const float out = DynamicsCompressorNode::curve(level, threshold, knee, ratio);
    EXPECT_LE(out, level + 1e-4);
    EXPECT_GT(out, last);
    last = out;
  }
}

TEST(DynamicsCompressorCurve, RatioOneChangesNothing) {
  EXPECT_FLOAT_EQ(DynamicsCompressorNode::curve(-3.0f, -24.0f, 30.0f, 1.0f), -3.0f);
}
