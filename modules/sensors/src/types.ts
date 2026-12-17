export type Listener<Event> = (event: Event) => void;

/** Android gives it in g, which is 9.8 m/s². */
export type AccelerometerMeasurement = {
	x: number;
	y: number;
	z: number;
	/** In seconds. On Android since the phone started. */
	timestamp: number;
};

export type BarometerMeasurement = {
	/** In hectopascals. */
	pressure: number;
	/** Only on iOS. */
	relativeAltitude?: number;
	timestamp: number;
};

export enum DeviceMotionOrientation {
	Portrait = 0,
	RightLandscape = 90,
	UpsideDown = 180,
	LeftLandscape = -90,
}

export type DeviceMotionMeasurement = {
	/** Without gravity, in m/s². */
	acceleration: null | { x: number; y: number; z: number; timestamp: number };
	/** In m/s². */
	accelerationIncludingGravity: { x: number; y: number; z: number; timestamp: number };
	/** The angles of the phone, in radians. */
	rotation: { alpha: number; beta: number; gamma: number; timestamp: number };
	/** In degrees per second. */
	rotationRate: null | { alpha: number; beta: number; gamma: number; timestamp: number };
	/** The time between updates that was asked for. */
	interval: number;
	orientation: DeviceMotionOrientation;
};

/** In radians per second. */
export type GyroscopeMeasurement = {
	x: number;
	y: number;
	z: number;
	timestamp: number;
};

/** In lux. */
export type LightSensorMeasurement = {
	illuminance: number;
	timestamp: number;
};

/** In microtesla. */
export type MagnetometerMeasurement = {
	x: number;
	y: number;
	z: number;
	timestamp: number;
};

export type MagnetometerUncalibratedMeasurement = {
	x: number;
	y: number;
	z: number;
	timestamp: number;
};
