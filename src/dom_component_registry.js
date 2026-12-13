import { PostOffice } from "./post_office.js";

class DOMComponentRegistry {
	static brokerLabel (){return "NewComponentRegistry";}

	static start() {
		if(DOMComponentRegistry.started){
			console.log("DOMComponentRegistry already started");
			return;
		}
		PostOffice.addGlobalListener(DOMComponentRegistry.brokerLabel(), (ev)=> {
			console.log("registering new component - ", ev.detail);
			// customElements.define(e.detail.name, e.detail._constructor);
		});
		// console.log("imp:", "REGISTERED BROKER === ", DOMComponentRegistry.brokerLabel);
		DOMComponentRegistry.started = true;
	}

	static add(webComp){
		// customElements.define(webComp.domElName, webComp);
		DOMComponentRegistry.components.push({name:webComp.domElName, error: webComp.error, instances: []});
		PostOffice.broadcastMsg(DOMComponentRegistry.brokerLabel(),{name: webComp.domElName}, document);
	}
	static list(){
		return this.components;
	}

	/** A removed component let go (removal.js): no longer found, nor kept from being collected. */
	static forget(instance) {
		const entry = DOMComponentRegistry.find(instance.domElName);
		if (entry) entry.instances = entry.instances.filter((i) => i !== instance);
	}

	static findInstance(uid) {
	  	var parent = null;
	    var entry = DOMComponentRegistry.list().find(_entry => {
	      parent = _entry.instances.find((_instance)=>{
	      	return _instance.uid == uid;
	      });
	      return parent;
	    });

	    return parent;
	}

	static find(domElName){
		return DOMComponentRegistry.list().find((_entry)=>{
			return _entry.name == domElName;
		})
	}

	static register(webComp) {
		if(typeof webComp.domElName == "function"){
			var webCompDomName = webComp.domElName();
		}else{
			var webCompDomName = webComp.domElName;
		}
		// Add the registry entry BEFORE customElements.define so that when
		// define() triggers an immediate upgrade (connectedCallback → _composeAncestry
		// → DOMComponentRegistry.update), the entry already exists and no 1-second
		// fallback wait is needed.  Without this, root components like <app-ui>
		// weren't registered for ~1 s, causing getParent() to return undefined on
		// the initial route fire (DOMContentLoaded fires < 1 s after page load).
		DOMComponentRegistry.add(webComp);
		try{
			customElements.define(webCompDomName, webComp);
		}catch(e){
			webComp.error = e;
			console.log("imp:", e);
		}
		// if(webComp.register){
		// 	webComp.register();
		// }
	}

	static async update(instance) {
		var _entry = DOMComponentRegistry.find(instance.domElName);

		if(!_entry){ //wait for 1 second. //for root components registry might not be available immediately during load.
	    	 _entry = await (new Promise((resolve, reject)=>{
	    	 	setTimeout(()=>{
		    	 	return resolve(DOMComponentRegistry.find.call(this, instance.domElName));
		    	},1000);
		    	setTimeout(()=>{
		    	 	return reject(null);
		    	},1500);
	    	 }))
	    }

		if(_entry && !instance.__removed){   // removed while it was looked up: never registered (removal.js)
			_entry.instances.push(instance);
		}
	}
}

DOMComponentRegistry.components = [];

export {
	DOMComponentRegistry
}