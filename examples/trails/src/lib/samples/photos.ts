import beechPath from "./photos/beech-path.webp";
import beechTrunks from "./photos/beech-trunks.webp";
import coastCalella from "./photos/coast-calella.webp";
import coastLlafranc from "./photos/coast-llafranc.webp";
import coastTamariu from "./photos/coast-tamariu.webp";
import montserratCliffs from "./photos/montserrat-cliffs.webp";
import montserratCross from "./photos/montserrat-cross.webp";
import nuriaValley from "./photos/nuria-valley.webp";
import rateraEncantats from "./photos/ratera-encantats.webp";
import rateraLarches from "./photos/ratera-larches.webp";
import rateraValley from "./photos/ratera-valley.webp";

interface Picture {
	src: string;
	/** Who took it, and the licence. `samples/README.md` has the links. */
	credit: string;
}

/** The pictures of the example hikes, by the name that the database keeps. */
export const pictures: Record<string, Picture | undefined> = {
	"beech-path": { src: beechPath, credit: "Jorge Franganillo, CC BY 3.0" },
	"beech-trunks": { src: beechTrunks, credit: "Felipe Gabaldón, CC BY 2.0" },
	"coast-calella": { src: coastCalella, credit: "Jorge Franganillo, CC BY 2.0" },
	"coast-llafranc": { src: coastLlafranc, credit: "Jorge Franganillo, CC BY 3.0" },
	"coast-tamariu": { src: coastTamariu, credit: "Jorge Franganillo, CC BY 2.0" },
	"montserrat-cliffs": { src: montserratCliffs, credit: "Itto Ogami, CC BY 3.0" },
	"montserrat-cross": { src: montserratCross, credit: "DimiTalen, CC0" },
	"nuria-valley": { src: nuriaValley, credit: "Alan Mattingly, CC0" },
	"ratera-encantats": { src: rateraEncantats, credit: "Vassil, CC0" },
	"ratera-larches": { src: rateraLarches, credit: "Enric Rubio Ros, CC BY 2.0" },
	"ratera-valley": { src: rateraValley, credit: "Jolaus, CC0" },
};
