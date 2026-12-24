import { Component } from "react";

/* Keeps one broken panel from blanking the whole app; shows the error instead. */
export default class Boundary extends Component {
  state = { err: null };
  static getDerivedStateFromError(err) { return { err }; }
  componentDidUpdate(prev) { if (this.state.err && prev.reset !== this.props.reset) this.setState({ err: null }); }
  render() {
    if (!this.state.err) return this.props.children;
    return <div className="warn"><b>{this.props.label || "This section"} could not be displayed.</b>
      <div className="sm mut" style={{ marginTop: 4 }}>{String(this.state.err.message || this.state.err)}</div>
      <div className="sm mut">If this says a package cannot be found, run <code>npm install</code> in the frontend folder and restart <code>npm run dev</code>.</div></div>;
  }
}
