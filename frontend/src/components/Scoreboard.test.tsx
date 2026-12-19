import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { sampleEvent, sampleSolve } from "../test/sampleSolve";
import Scoreboard from "./Scoreboard";

describe("Scoreboard", () => {
  it("renders the tiles for a finished solve", () => {
    render(<Scoreboard event={sampleEvent} solve={sampleSolve} />);
    const board = screen.getByTestId("scoreboard");
    expect(within(screen.getByTestId("tile-broken")).getByText("0")).toBeInTheDocument();
    expect(within(screen.getByTestId("tile-elders")).getByText("1/2")).toBeInTheDocument();
    expect(within(screen.getByTestId("tile-group")).getByText("88%")).toBeInTheDocument();
    expect(within(screen.getByTestId("tile-rules")).getByText("2/2")).toBeInTheDocument();
    const best = within(board).getByText(/★ best/);
    expect(best).toHaveTextContent("seed 3: 42");
    expect(within(board).getByText(/seed 2: 35/)).toHaveTextContent("· 1 broken");
    expect(within(board).getByText("Best of 4 parallel runs on AWS Step Functions + Lambda")).toBeInTheDocument();
  });

  it("renders nothing while the solve is running", () => {
    const { container } = render(
      <Scoreboard event={sampleEvent} solve={{ ...sampleSolve, status: "RUNNING", result: null }} />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
