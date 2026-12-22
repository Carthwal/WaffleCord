// Appended after the supplied desktop voice wrapper has exported its engine.
(function enableStereo(engine) {
  const create = engine.createVoiceConnectionWithOptions;
  engine.createVoiceConnectionWithOptions = function (...args) {
    const connection = create.apply(this, args);
    if (args[1]?.context === "stream" || args[1]?.streamUserId) return connection;

    const setOptions = connection.setTransportOptions;
    connection.setTransportOptions = function (options) {
      const encoder = options?.audioEncoder;
      if (typeof encoder?.name !== "string" || encoder.name.toLowerCase() !== "opus") {
        return setOptions.call(this, options);
      }
      return setOptions.call(this, {
        ...options,
        audioEncoder: { ...encoder, channels: 2, params: { ...encoder.params, stereo: "1" } },
      });
    };
    return connection;
  };
})(module.exports);
