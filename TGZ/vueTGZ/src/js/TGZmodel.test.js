import { beforeEach, describe, expect, it } from "vitest"
import { createPinia, setActivePinia } from "pinia"

import * as rf from "./TGZreference"
import * as model from "./TGZmodel"
import * as map from "./TGZmap"
import { useModelStore } from "../stores/TGZstore.js"
import { usePersonalStore } from "../stores/TGZpersonal.js"

function makePlayer(index = 0) {
	return {
		name: `p${index}`,
		displayName: `P${index}`,
		colour: index,
		cows: 10,
		monuments: [],
		craftsmen: [],
		craftsmenPrices: [0, 0, 0, 0, 0, 0, 0, 0],
		god: [[rf.NO_god, 0]],
		specialists: [],
		techs: [],
		maxVR: 20,
	}
}

function setup(...players) {
	setActivePinia(createPinia())
	const store = useModelStore()
	const personal = usePersonalStore()
	personal.gameCreationTimestamp = 0
	personal.name = "p0"
	store.players.splice(0, store.players.length, ...players)
	store.gameflow.turn = 1
	store.gameflow.phase = rf.PHASE_BUILD
	store.gameflow.turnOrder.splice(0, store.gameflow.turnOrder.length, 0)
	store.gameflow.fullTurnOrder.splice(0, store.gameflow.fullTurnOrder.length, ...players.map((_, i) => i))
	return { store, personal }
}

beforeEach(() => {
	setActivePinia(createPinia())
})

describe("TGZ VR", () => {
	it("starts at 20 and applies god and specialist modifiers", () => {
		const player = makePlayer()
		player.god = [[rf.OBATALA, 0]]
		player.specialists.push([rf.SHAMAN, 0])
		setup(player)
		expect(model.getVR(player)).toBe(30)
	})

	it("applies Xango -2 and Alajire +5", () => {
		const xangoPlayer = makePlayer(0)
		xangoPlayer.god = [[rf.XANGO, 0]]
		const alajirePlayer = makePlayer(1)
		alajirePlayer.god = [[rf.ALAJIRE, 0]]
		const other = makePlayer(2)
		setup(xangoPlayer, alajirePlayer, other)

		expect(model.getVR(xangoPlayer)).toBe(23)
		expect(model.getVR(alajirePlayer)).toBe(22)
		expect(model.getVR(other)).toBe(25)
	})

	it("allows a 42-VR Alajire player to take Xango because the recalculated VR is 40", () => {
		const alajirePlayer = makePlayer(0)
		alajirePlayer.god = [[rf.ALAJIRE, 0]]
		const player = makePlayer(1)
		player.specialists.push([rf.SHAMAN, 0], [rf.SHAMAN, 0])
		player.techs.push(
			[rf.DIAMOND_CUTTER_TECH_A, 0],
			[rf.DIAMOND_CUTTER_TECH_A, 0],
			[rf.DIAMOND_CUTTER_TECH_A, 0],
			[rf.IVORY_CARVER_TECH_A, 0],
			[rf.POTTER_TECH_A, 0],
			[rf.WOOD_CARVER_TECH_A, 0]
		)
		setup(alajirePlayer, player)

		expect(model.getVR(player, true)).toBe(42)
		expect(model.getVR(player, true, rf.XANGO)).toBe(40)
	})

	it("applies Gu's one-VR technology rule when Gu is the candidate", () => {
		const player = makePlayer()
		player.techs.push([rf.DIAMOND_CUTTER_TECH_A, 0], [rf.POTTER_TECH_A, 0])
		setup(player)
		expect(model.getVR(player, true, rf.GU)).toBe(26)
	})
})

describe("TGZ scoring", () => {
	it("uses the monument chart", () => {
		const player = makePlayer()
		player.monuments.push([10, 4])
		setup(player)
		expect(model.getScore(0)).toBe(13)
	})

	it("splits Yemoja upgrades between the owner and Yemoja", () => {
		const owner = makePlayer(0)
		owner.monuments.push([10, 4])
		const yemoja = makePlayer(1)
		yemoja.god = [[rf.YEMOJA, 0]]
		const { store } = setup(owner, yemoja)
		store.history.push([rf.HIST_RAISE_MON, 1, 0, [[10, 3]]])

		expect(model.getScore(0)).toBe(9)
		expect(model.getScore(1)).toBe(4)
	})
})

describe("Anyanwu", () => {
	it("offers only the player's level 1 and 2 monuments", () => {
		const player = makePlayer()
		player.monuments.push([10, 1], [11, 2], [12, 3])
		const { store } = setup(player)
		store.availablegods.push(rf.ANYANWU)

		model.setgod(rf.ANYANWU)

		expect(store.context.action).toBe(rf.ACT_CHOOSE_ANYANWU_MON)
		expect(store.context.canSelectRaiseMonument).toEqual([10, 11])
	})
})

describe("VR stack order", () => {
	it("puts a player who drops back to a shared VR on top of the starting stack", () => {
		const players = [makePlayer(0), makePlayer(1), makePlayer(2)]
		players.forEach((player, seat) => (player.maxVR = model.startingMaxVR(seat, players.length)))
		setup(...players)

		players[2].specialists.push([rf.BUILDER, 0])
		model.adjustMaxVR(players[2])
		players[2].specialists.splice(0)
		model.adjustMaxVR(players[2])

		expect(players[2].maxVR).toBeLessThan(players[0].maxVR)
		expect(players[0].maxVR).toBeLessThan(players[1].maxVR)
	})
})

describe("Tiurakh", () => {
	it("still needs a craftsman to raise a level 1 monument", () => {
		const player = makePlayer()
		player.god = [[rf.TIURAKH, 0]]
		player.monuments.push([0, 1])
		const { store } = setup(player)
		store.mapTiles.splice(0, store.mapTiles.length, ...new Array(18).fill(0))
		store.coords.splice(0, store.coords.length, ...new Array(18 * 18).fill(rf.EMPTY_SQ))
		store.coords[0] = 51

		expect(model.canSelectRaiseMonument(player.monuments[0])).toBe(false)
	})
})

describe("Agwu Nsi with a Blacksmith", () => {
	it("never takes diamonds and still needs two different resources", () => {
		const player = makePlayer()
		player.god = [[rf.AGWU_NSI, 0]]
		const { store } = setup(player)
		store.mapTiles.splice(0, store.mapTiles.length, ...new Array(18).fill(0))
		store.coords.splice(0, store.coords.length, ...new Array(18 * 18).fill(rf.EMPTY_SQ))
		const blacksmith = [0, rf.BLACKSMITH_TILE, 0]
		store.coords[2] = rf.WOOD_SQ
		store.coords[3] = rf.WOOD_SQ
		store.coords[4] = rf.DIAMOND_SQ
		store.coords[38] = rf.CLAY_SQ

		expect(map.getAllUndepletedResourceSquaresToHighlight(blacksmith, 3, []).sort((a, b) => a - b)).toEqual([2, 3, 38])
		expect(map.getAllUndepletedResourceSquaresToHighlight(blacksmith, 3, [rf.WOOD_SQ])).toEqual([38])
	})
})

describe("Blacksmith placement", () => {
	it("accepts a tile that reaches each resource from a different square", () => {
		const { store } = setup(makePlayer())
		store.mapTiles.splice(0, store.mapTiles.length, ...new Array(18).fill(0))
		store.coords.splice(0, store.coords.length, ...new Array(18 * 18).fill(rf.EMPTY_SQ))
		// Tile at columns 6-7: wood is 3 steps from column 6 only, clay 3 steps from column 7 only
		store.coords[3] = rf.WOOD_SQ
		store.coords[10] = rf.CLAY_SQ

		const [validSquares] = map.getAllowedIndexesToPlacePriCraftsman(rf.BLACKSMITH_TILE, 3, 0)
		expect(validSquares).toContain(6)
		expect(validSquares).not.toContain(5)
	})
})

describe("Raise check", () => {
	function setupTwoPottersAroundMonument(god) {
		const player = makePlayer()
		player.god = [[god, 0]]
		player.monuments.push([0, 2])
		player.craftsmen.push([2, rf.POTTER_TILE, 0], [36, rf.POTTER_TILE, 0])
		player.craftsmenPrices = [1, 1, 1, 1, 1, 1, 1, 1]
		const { store } = setup(player)
		store.mapTiles.splice(0, store.mapTiles.length, ...new Array(18).fill(0))
		store.coords.splice(0, store.coords.length, ...new Array(18 * 18).fill(rf.EMPTY_SQ))
		store.coords[0] = 52
		store.coords[2] = store.coords[3] = rf.POTTER_SQ
		store.coords[36] = store.coords[37] = rf.POTTER_SQ
		store.coords[20] = store.coords[21] = rf.CLAY_SQ
		return player
	}

	it("needs two different ritual good types, not two craftsmen, for a level 2 monument", () => {
		const player = setupTwoPottersAroundMonument(rf.NO_god)
		expect(model.canSelectRaiseMonument(player.monuments[0])).toBe(false)
	})

	it("lets Tsui-Goab use the same type twice", () => {
		const player = setupTwoPottersAroundMonument(rf.TSUI_GOAB)
		expect(model.canSelectRaiseMonument(player.monuments[0])).toBe(true)
	})
})

describe("Raise check after Yemoja", () => {
	it("still checks craftsmen when another player just raised the monument", () => {
		const owner = makePlayer(0)
		owner.monuments.push([0, 3])
		const yemoja = makePlayer(1)
		yemoja.god = [[rf.YEMOJA, 0]]
		const { store } = setup(owner, yemoja)
		store.mapTiles.splice(0, store.mapTiles.length, ...new Array(18).fill(0))
		store.coords.splice(0, store.coords.length, ...new Array(18 * 18).fill(rf.EMPTY_SQ))
		store.coords[0] = 53
		store.history.push([rf.HIST_RAISE_MON, 1, 0, [[0, 3]]])

		expect(model.canSelectRaiseMonument(owner.monuments[0])).toBe(false)
	})
})
